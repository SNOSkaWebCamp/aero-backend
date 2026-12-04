from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.core.security import SESSION_COOKIE, decode_access_token
from app.models.auth_challenge import AuthChallenge
from app.models.auth_session import AuthSession
from app.schemas.user import UserCreate
from app.services import mailer
from app.services.email_auth import cleanup_auth_records
from create_admin import create_admin

pytestmark = pytest.mark.anyio


@pytest.fixture
def codes(monkeypatch: pytest.MonkeyPatch) -> dict[str, str]:
    sent: dict[str, str] = {}

    def record(email: str, code: str, purpose: str) -> None:
        sent[email] = code

    monkeypatch.setattr(mailer, "send_email_code", record)
    return sent


def new_account(role: str) -> dict[str, str]:
    return {
        "email": f"{uuid4().hex}@example.com",
        "name": "Тестовый пользователь",
        "password": "test-password-123",
        "role": role,
    }


async def start_login(client: AsyncClient, account: dict[str, str]) -> str:
    response = await client.post(
        "/auth/login", json={"email": account["email"], "password": account["password"]}
    )
    assert response.status_code == 202
    assert "access_token" not in response.json()
    assert "set-cookie" not in response.headers
    return response.json()["challenge_id"]


async def confirm(client: AsyncClient, challenge_id: str, code: str) -> None:
    response = await client.post("/auth/verify", json={"challenge_id": challenge_id, "code": code})
    assert response.status_code == 204
    assert response.content == b""
    cookie = response.headers["set-cookie"]
    assert cookie.startswith(SESSION_COOKIE + "=")
    assert "HttpOnly" in cookie and "SameSite=lax" in cookie
    assert ("; Secure" in cookie) is settings.session_cookie_secure


@pytest.mark.parametrize("role", ["renter", "owner"])
async def test_register_verify_login_and_logout(client: AsyncClient, codes: dict[str, str], role: str):
    data = new_account(role)
    registration = await client.post("/auth/register", json=data)
    assert registration.status_code == 202
    assert "access_token" not in registration.json()
    assert "set-cookie" not in registration.headers
    challenge_id = registration.json()["challenge_id"]
    assert (await client.get("/auth/me")).status_code == 401
    assert (await client.post(
        "/auth/login", json={"email": data["email"], "password": data["password"]}
    )).status_code == 401

    await confirm(client, challenge_id, codes[data["email"]])
    profile = (await client.get("/auth/me")).json()
    assert profile["email"] == data["email"]
    assert profile["name"] == data["name"]
    assert profile["role"]["role_name"] == role
    assert "password_hash" not in profile

    replay = await client.post("/auth/verify", json={
        "challenge_id": challenge_id, "code": codes[data["email"]],
    })
    assert replay.status_code == 410
    assert (await client.post("/auth/logout", headers={"X-Aero-Request": "0"})).status_code == 403
    assert (await client.post("/auth/logout")).status_code == 204
    assert (await client.get("/auth/me")).status_code == 401

    challenge_id = await start_login(client, data)
    assert (await client.get("/auth/me")).status_code == 401
    await confirm(client, challenge_id, codes[data["email"]])
    assert (await client.get("/auth/me")).json() == profile


async def test_logout_revokes_only_the_current_session(
    client: AsyncClient, codes: dict[str, str], monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(settings, "session_cookie_secure", True)
    account = new_account("renter")
    email = account["email"]
    registration = await client.post("/auth/register", json=account)
    await confirm(client, registration.json()["challenge_id"], codes[email])
    first_token = client.cookies.get(SESSION_COOKIE)

    challenge = await start_login(client, account)
    await confirm(client, challenge, codes[email])
    second_token = client.cookies.get(SESSION_COOKIE)
    assert first_token and second_token and first_token != second_token

    logged_out = await client.post("/auth/logout")
    assert logged_out.status_code == 204
    assert "; Secure" in logged_out.headers["set-cookie"]
    assert client.cookies.get(SESSION_COOKIE) is None

    revoked_cookie = {"Cookie": f"{SESSION_COOKIE}={second_token}"}
    assert (await client.get("/auth/me", headers=revoked_cookie)).status_code == 401
    assert (await client.post("/auth/logout", headers=revoked_cookie)).status_code == 204
    other_session = await client.get(
        "/auth/me", headers={"Cookie": f"{SESSION_COOKIE}={first_token}"}
    )
    assert other_session.status_code == 200
    assert other_session.json()["email"] == email


async def test_local_http_remains_available_with_an_explicit_cookie_override(
    client: AsyncClient, codes: dict[str, str], monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(settings, "session_cookie_secure", False)
    client.base_url = "http://test"
    account = new_account("owner")
    registration = await client.post("/auth/register", json=account)
    await confirm(client, registration.json()["challenge_id"], codes[account["email"]])
    assert (await client.get("/auth/me")).status_code == 200


async def test_expired_session_is_rejected_and_cleaned(
    client: AsyncClient, codes: dict[str, str], db_session_factory: sessionmaker[Session],
):
    account = new_account("renter")
    registration = await client.post("/auth/register", json=account)
    await confirm(client, registration.json()["challenge_id"], codes[account["email"]])
    token = client.cookies.get(SESSION_COOKIE)
    assert token is not None
    claims = decode_access_token(token)
    assert claims is not None

    with db_session_factory() as db:
        session = db.get(AuthSession, claims.session_id)
        assert session is not None
        session.expires_at = datetime.now(UTC) - timedelta(minutes=1)
        db.commit()

    assert (await client.get("/auth/me")).status_code == 401
    with db_session_factory() as db:
        cleanup_auth_records(db)
        assert db.get(AuthSession, claims.session_id) is None


async def test_resend_rotates_code_and_preserves_attempts(
    client: AsyncClient, db_session_factory: sessionmaker[Session], codes: dict[str, str],
):
    data = new_account("renter")
    challenge = (await client.post("/auth/register", json=data)).json()["challenge_id"]
    previous = codes[data["email"]]
    incorrect = f"{(int(previous) + 1) % 1_000_000:06}"
    assert (await client.post("/auth/verify", json={"challenge_id": challenge, "code": incorrect})).status_code == 400
    assert (await client.post("/auth/resend", json={"challenge_id": challenge})).status_code == 429
    with db_session_factory() as db:
        stored = db.get(AuthChallenge, UUID(challenge))
        assert stored is not None
        assert stored.code_digest != previous
        stored.sent_at = datetime.now(UTC) - timedelta(minutes=6)
        stored.expires_at = datetime.now(UTC) - timedelta(minutes=1)
        db.commit()

    expired = await client.post("/auth/verify", json={"challenge_id": challenge, "code": previous})
    assert expired.status_code == 410
    assert (await client.post("/auth/resend", json={"challenge_id": challenge})).status_code == 202
    assert codes[data["email"]] != previous
    with db_session_factory() as db:
        assert db.get(AuthChallenge, UUID(challenge)).attempts_left == 4

    stale = await client.post("/auth/verify", json={"challenge_id": challenge, "code": previous})
    assert stale.status_code == 400
    await confirm(client, challenge, codes[data["email"]])


async def test_limits_and_csrf(client: AsyncClient, codes: dict[str, str]):
    account = new_account("renter")
    for _ in range(5):
        issued = await client.post("/auth/register", json=account)
        assert issued.status_code == 202
    assert (await client.post("/auth/register", json=account)).status_code == 429

    challenge = issued.json()["challenge_id"]
    code = codes[account["email"]]
    verify = await client.post(
        "/auth/verify", json={"challenge_id": challenge, "code": code},
        headers={"X-Aero-Request": "0"},
    )
    assert verify.status_code == 403
    incorrect = f"{(int(code) + 1) % 1_000_000:06}"
    for status_code in (400, 400, 400, 400, 429):
        assert (await client.post("/auth/verify", json={
            "challenge_id": challenge, "code": incorrect,
        })).status_code == status_code
    assert (await client.post("/auth/verify", json={
        "challenge_id": challenge, "code": code,
    })).status_code == 429


async def test_wrong_password_and_old_bearer_are_rejected(client: AsyncClient, codes: dict[str, str]):
    account = new_account("owner")
    invalid = await client.post("/auth/register", json={**account, "password": "short"})
    assert invalid.status_code == 422
    registration = await client.post("/auth/register", json=account)
    await confirm(client, registration.json()["challenge_id"], codes[account["email"]])
    current_token = client.cookies.get(SESSION_COOKIE)
    await client.post("/auth/logout")
    login = await client.post("/auth/login", json={"email": account["email"], "password": "wrong"})
    assert login.status_code == 401
    me = await client.get("/auth/me", headers={"Authorization": f"Bearer {current_token}"})
    assert me.status_code == 401


async def test_provisioned_admin_can_sign_in(
    client: AsyncClient, db_session_factory: sessionmaker[Session], codes: dict[str, str],
):
    account = new_account("admin")
    data = UserCreate.model_validate(account)
    with db_session_factory() as db:
        admin = create_admin(db, data)
        assert admin.password_hash != data.password

    challenge_id = await start_login(client, account)
    assert (await client.get("/admin/stats")).status_code == 401
    await confirm(client, challenge_id, codes[data.email])
    profile = await client.get("/auth/me")
    assert profile.json()["role"]["role_name"] == "admin"
    assert (await client.get("/admin/stats")).status_code == 200
    users = await client.get("/admin/users")
    assert users.status_code == 200
    row = next(user for user in users.json() if user["email"] == data.email)
    assert row["full_name"] == data.name
    assert row["role"]["role_name"] == "admin"
    response = await client.patch(f"/admin/users/{row['id']}/role", json={"role": "renter"})
    assert response.status_code == 400
    assert (await client.get("/owner/requests")).status_code == 403


async def test_public_registration_prevents_admin_and_duplicate_accounts(
    client: AsyncClient, db_session_factory: sessionmaker[Session], codes: dict[str, str],
):
    data = new_account("admin")
    assert (await client.post("/auth/register", json=data)).status_code == 422

    owner = await client.post("/auth/register", json={**data, "role": "owner"})
    await confirm(client, owner.json()["challenge_id"], codes[data["email"]])
    assert (await client.post("/auth/register", json={**data, "role": "owner"})).status_code == 409
    with db_session_factory() as db, pytest.raises(ValueError, match="уже существует"):
        create_admin(db, UserCreate.model_validate(data))
    assert (await client.get("/auth/me")).json()["role"]["role_name"] == "owner"

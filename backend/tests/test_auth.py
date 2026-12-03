import os
from collections.abc import AsyncIterator, Iterator
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.db import get_db
from app.core.security import SESSION_COOKIE
from app.main import app
from app.models.auth_challenge import AuthChallenge
from app.schemas.user import UserCreate
from app.services import mailer
from create_admin import create_admin

test_database_url = os.environ.get("TEST_DATABASE_URL")
pytestmark = [
    pytest.mark.anyio,
    pytest.mark.skipif(
        not test_database_url,
        reason="Укажите TEST_DATABASE_URL с применёнными миграциями",
    ),
]


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
def db_session_factory() -> Iterator[sessionmaker[Session]]:
    engine = create_engine(test_database_url)
    try:
        with engine.connect() as connection:
            transaction = connection.begin()
            try:
                yield sessionmaker(
                    bind=connection, join_transaction_mode="create_savepoint"
                )
            finally:
                transaction.rollback()
    finally:
        engine.dispose()


@pytest.fixture
async def client(db_session_factory: sessionmaker[Session]) -> AsyncIterator[AsyncClient]:
    async def test_db() -> AsyncIterator[Session]:
        with db_session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = test_db
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test", headers={"X-Aero-Request": "1"}
        ) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.pop(get_db, None)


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

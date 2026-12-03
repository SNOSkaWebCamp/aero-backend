import os
from collections.abc import AsyncIterator, Iterator
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.db import get_db
from app.main import app
from app.schemas.user import UserCreate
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
            transport=ASGITransport(app=app), base_url="http://test"
        ) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.pop(get_db, None)


def new_account(role: str) -> dict[str, str]:
    return {
        "email": f"{uuid4().hex}@example.com",
        "name": "Тестовый пользователь",
        "password": "test-password-123",
        "role": role,
    }


@pytest.mark.parametrize("role", ["renter", "owner"])
async def test_register_login_and_profile(client: AsyncClient, role: str):
    data = new_account(role)
    registration = await client.post("/auth/register", json=data)

    assert registration.status_code == 201, registration.text
    profile = registration.json()
    assert profile["email"] == data["email"]
    assert profile["name"] == data["name"]
    assert profile["role"]["role_name"] == role
    assert "password_hash" not in profile

    login = await client.post(
        "/auth/login", json={"email": data["email"], "password": data["password"]}
    )
    assert login.status_code == 200, login.text
    assert login.json()["token_type"] == "bearer"

    me = await client.get(
        "/auth/me", headers={"Authorization": f"Bearer {login.json()['access_token']}"}
    )
    assert me.status_code == 200, me.text
    assert me.json() == profile


async def test_duplicate_registration_leaves_the_original_account_usable(
    client: AsyncClient,
):
    data = new_account("renter")
    registration = await client.post("/auth/register", json=data)
    assert registration.status_code == 201

    duplicate = await client.post("/auth/register", json={**data, "role": "owner"})
    assert duplicate.status_code == 409
    login = await client.post(
        "/auth/login", json={"email": data["email"], "password": data["password"]}
    )
    assert login.status_code == 200
    me = await client.get(
        "/auth/me", headers={"Authorization": f"Bearer {login.json()['access_token']}"}
    )
    assert me.status_code == 200
    assert me.json()["role"]["role_name"] == "renter"


async def test_rejects_invalid_registration_and_unauthorized_requests(
    client: AsyncClient,
):
    data = new_account("owner")
    invalid = await client.post("/auth/register", json={**data, "password": "short"})
    assert invalid.status_code == 422
    registration = await client.post("/auth/register", json=data)
    assert registration.status_code == 201

    login = await client.post(
        "/auth/login", json={"email": data["email"], "password": "wrong-password"}
    )
    assert login.status_code == 401
    for headers in ({}, {"Authorization": "Bearer invalid-token"}):
        me = await client.get("/auth/me", headers=headers)
        assert me.status_code == 401
        assert me.headers["WWW-Authenticate"] == "Bearer"


async def test_provisioned_admin_can_sign_in(
    client: AsyncClient, db_session_factory: sessionmaker[Session],
):
    data = UserCreate.model_validate(new_account("admin"))
    with db_session_factory() as db:
        admin = create_admin(db, data)
        assert admin.password_hash != data.password

    login = await client.post(
        "/auth/login", json={"email": data.email, "password": data.password}
    )
    assert login.status_code == 200
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    profile = await client.get("/auth/me", headers=headers)
    assert profile.status_code == 200
    assert profile.json()["role"]["role_name"] == "admin"
    assert (await client.get("/bookings", headers=headers)).status_code == 200
    assert (await client.get("/owner/requests", headers=headers)).status_code == 403


async def test_admin_requires_provisioning_and_rejects_existing_account(
    client: AsyncClient, db_session_factory: sessionmaker[Session],
):
    data = new_account("admin")
    public = await client.post("/auth/register", json=data)
    assert public.status_code == 422

    owner = await client.post("/auth/register", json={**data, "role": "owner"})
    assert owner.status_code == 201
    with db_session_factory() as db, pytest.raises(ValueError, match="уже существует"):
        create_admin(db, UserCreate.model_validate(data))

    login = await client.post(
        "/auth/login", json={"email": data["email"], "password": data["password"]}
    )
    assert login.status_code == 200
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    profile = await client.get("/auth/me", headers=headers)
    assert profile.status_code == 200
    assert profile.json()["role"]["role_name"] == "owner"

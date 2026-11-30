import os
from collections.abc import AsyncIterator, Iterator
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.main import app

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
async def client() -> AsyncIterator[AsyncClient]:
    engine = create_engine(test_database_url)
    try:
        with engine.connect() as connection:
            transaction = connection.begin()

            async def test_db() -> Iterator[Session]:
                with Session(
                    bind=connection, join_transaction_mode="create_savepoint"
                ) as session:
                    yield session

            app.dependency_overrides[get_db] = test_db
            try:
                async with AsyncClient(
                    transport=ASGITransport(app=app), base_url="http://test"
                ) as test_client:
                    yield test_client
            finally:
                app.dependency_overrides.pop(get_db, None)
                transaction.rollback()
    finally:
        engine.dispose()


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

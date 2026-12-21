import os
from collections.abc import AsyncIterator, Iterator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

# Unit tests do not need a running database. Integration tests override get_db.
os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://aero@127.0.0.1/aero")
os.environ.setdefault("SECRET_KEY", "aero-tests-only-key-never-use-in-production")
os.environ.setdefault("KAFKA_ENABLED", "false")


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
def db_session_factory() -> Iterator[sessionmaker[Session]]:
    database_url = os.environ.get("TEST_DATABASE_URL")
    if not database_url:
        pytest.skip("Укажите TEST_DATABASE_URL с применёнными миграциями")

    engine = create_engine(database_url)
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
    from app.core.db import get_db
    from app.main import app

    async def test_db() -> AsyncIterator[Session]:
        with db_session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = test_db
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app),
            base_url="https://test",
            headers={"X-Aero-Request": "1"},
        ) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.pop(get_db, None)

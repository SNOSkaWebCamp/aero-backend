from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt

from app.core.config import settings
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)


def test_password_hash_accepts_only_the_original_password():
    password = "test-password-123"
    hashed = hash_password(password)

    assert hashed != password
    assert verify_password(password, hashed)
    assert not verify_password("wrong-password", hashed)
    assert not verify_password(password, "invalid-hash")


def test_access_token_preserves_user_uuid():
    user_id = uuid4()

    assert decode_access_token(create_access_token(user_id)) == user_id


def test_access_token_requires_a_nonexpired_expiration():
    subject = str(uuid4())
    expired = datetime.now(UTC) - timedelta(minutes=1)

    for payload in ({"sub": subject}, {"sub": subject, "exp": expired}):
        token = jwt.encode(payload, settings.secret_key, algorithm=settings.algorithm)
        assert decode_access_token(token) is None

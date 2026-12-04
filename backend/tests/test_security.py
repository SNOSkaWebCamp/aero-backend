from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt

from app.core.config import Settings, settings
from app.core.security import (
    SessionClaims,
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


def test_access_token_preserves_user_and_session_ids():
    claims = SessionClaims(uuid4(), uuid4())
    expires_at = datetime.now(UTC) + timedelta(minutes=1)

    token = create_access_token(claims.user_id, claims.session_id, expires_at)
    assert decode_access_token(token) == claims


def test_access_token_requires_session_id_and_valid_expiration():
    now = datetime.now(UTC)
    claims = {"sub": str(uuid4()), "jti": str(uuid4()), "kind": "email_session"}
    for payload in (
        claims,
        {**claims, "exp": now - timedelta(minutes=1)},
        {"sub": claims["sub"], "exp": now + timedelta(minutes=1), "kind": "email_session"},
    ):
        token = jwt.encode(payload, settings.secret_key, algorithm=settings.algorithm)
        assert decode_access_token(token) is None


def test_session_cookies_require_https_by_default(monkeypatch):
    monkeypatch.delenv("SESSION_COOKIE_SECURE", raising=False)
    default_settings = Settings(_env_file=None)
    assert default_settings.session_cookie_secure is True

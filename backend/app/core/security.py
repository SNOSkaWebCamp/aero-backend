from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.config import settings

_hasher = PasswordHasher()
SESSION_COOKIE = "aero_session"


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    try:
        return _hasher.verify(hashed, password)
    except (VerificationError, InvalidHashError):
        return False


@dataclass(frozen=True)
class SessionClaims:
    user_id: UUID
    session_id: UUID


def create_access_token(user_id: UUID, session_id: UUID, expires_at: datetime) -> str:
    payload = {
        "sub": str(user_id),
        "jti": str(session_id),
        "exp": expires_at,
        "kind": "email_session",
    }
    return jwt.encode(payload, settings.secret_key, algorithm=settings.algorithm)


def decode_access_token(token: str) -> SessionClaims | None:
    try:
        payload = jwt.decode(
            token,
            settings.secret_key,
            algorithms=[settings.algorithm],
            options={"require": ["sub", "jti", "exp", "kind"]},
        )
        if payload["kind"] != "email_session":
            return None
        user_id, session_id = payload["sub"], payload["jti"]
        if not isinstance(user_id, str) or not isinstance(session_id, str):
            return None
        return SessionClaims(UUID(user_id), UUID(session_id))
    except (jwt.InvalidTokenError, ValueError):
        return None

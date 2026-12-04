from datetime import UTC, datetime, timedelta

from sqlalchemy import update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import SessionClaims
from app.models.auth_session import AuthSession
from app.models.user import User


def create_session(db: Session, user: User) -> AuthSession:
    now = datetime.now(UTC).replace(microsecond=0)
    session = AuthSession(
        user=user,
        expires_at=now + timedelta(minutes=settings.access_token_expire_minutes),
    )
    db.add(session)
    return session


def revoke_session(db: Session, claims: SessionClaims) -> None:
    db.execute(
        update(AuthSession)
        .where(
            AuthSession.id == claims.session_id,
            AuthSession.user_id == claims.user_id,
            AuthSession.revoked_at.is_(None),
        )
        .values(revoked_at=datetime.now(UTC))
    )
    db.commit()

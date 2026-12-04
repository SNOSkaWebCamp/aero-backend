import hmac
import math
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import case, delete, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.auth_challenge import AuthChallenge, AuthSendLimit
from app.models.auth_session import AuthSession
from app.models.user import User
from app.schemas.user import AuthChallengeRead
from app.services import mailer
from app.services.auth_sessions import create_session

CODE_TTL = timedelta(minutes=5)
CHALLENGE_TTL = timedelta(minutes=30)
RESEND_DELAY = timedelta(seconds=60)
SEND_WINDOW = timedelta(minutes=15)
MAX_ATTEMPTS = 5
EMAIL_TAKEN = "Пользователь с таким email уже существует"


def _code_digest(challenge_id: uuid.UUID, code: str) -> str:
    payload = f"aero:email-code:{challenge_id}:{code}".encode()
    return hmac.digest(settings.secret_key.encode(), payload, "sha256").hex()


def _charge_send(db: Session, key: str, now: datetime, limit: int) -> None:
    table = AuthSendLimit
    window_expired = table.window_started_at <= now - SEND_WINDOW
    statement = insert(table).values(key=key, window_started_at=now, count=1)
    statement = statement.on_conflict_do_update(
        index_elements=[table.key],
        set_={
            "count": case((window_expired, 1), else_=table.count + 1),
            "window_started_at": case((window_expired, now), else_=table.window_started_at),
        },
        where=or_(window_expired, table.count < limit),
    ).returning(table.key)
    if db.scalar(statement) is None:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, "Слишком много запросов на отправку кода"
        )


def _send_code(db: Session, challenge: AuthChallenge, ip: str) -> AuthChallengeRead:
    now = datetime.now(UTC)
    _charge_send(db, f"ip:{ip}", now, 30)
    _charge_send(db, f"email:{challenge.email.casefold()}", now, 5)

    while True:
        code = f"{secrets.randbelow(1_000_000):06}"
        digest = _code_digest(challenge.id, code)
        if digest != challenge.code_digest:
            break

    try:
        mailer.send_email_code(challenge.email, code, challenge.purpose)
    except mailer.MailDeliveryError:
        # Count failed deliveries toward the quota while preserving any previous code.
        db.commit()
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "Не удалось отправить письмо с кодом"
        ) from None

    challenge.code_digest = digest
    challenge.sent_at = now
    challenge.expires_at = now + CODE_TTL
    db.add(challenge)
    db.commit()
    return AuthChallengeRead(
        challenge_id=challenge.id,
        email=challenge.email,
        expires_at=challenge.expires_at,
        resend_at=now + RESEND_DELAY,
    )


def issue_code(db: Session, challenge: AuthChallenge, ip: str) -> AuthChallengeRead:
    challenge.id = uuid.uuid4()
    challenge.created_at = datetime.now(UTC)
    challenge.attempts_left = MAX_ATTEMPTS
    return _send_code(db, challenge, ip)


def _locked_challenge(db: Session, challenge_id: uuid.UUID) -> AuthChallenge:
    challenge = db.get(AuthChallenge, challenge_id, with_for_update=True)
    if (
        challenge is None or challenge.consumed_at is not None
        or challenge.created_at + CHALLENGE_TTL <= datetime.now(UTC)
    ):
        raise HTTPException(status.HTTP_410_GONE, "Начните подтверждение заново")
    if challenge.attempts_left == 0:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Попытки проверки исчерпаны")
    return challenge


def resend_code(db: Session, challenge_id: uuid.UUID, ip: str) -> AuthChallengeRead:
    challenge = _locked_challenge(db, challenge_id)
    wait = (challenge.sent_at + RESEND_DELAY - datetime.now(UTC)).total_seconds()
    if wait > 0:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Подождите перед повторной отправкой",
            headers={"Retry-After": str(math.ceil(wait))},
        )
    return _send_code(db, challenge, ip)


def verify_code(db: Session, challenge_id: uuid.UUID, code: str) -> AuthSession:
    challenge = _locked_challenge(db, challenge_id)
    now = datetime.now(UTC)
    if challenge.expires_at <= now:
        raise HTTPException(status.HTTP_410_GONE, "Срок действия кода истёк")
    if not hmac.compare_digest(challenge.code_digest, _code_digest(challenge.id, code)):
        challenge.attempts_left -= 1
        db.commit()
        if challenge.attempts_left == 0:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Попытки проверки исчерпаны")
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Неверный код")

    email = challenge.email
    if challenge.purpose == "register":
        user = User(
            email=email,
            name=challenge.name,
            password_hash=challenge.password_hash,
            role_id=challenge.role_id,
        )
        db.add(user)
    else:
        user = db.get(User, challenge.user_id)
        if user is None or user.email != email:
            raise HTTPException(status.HTTP_410_GONE, "Начните подтверждение заново")

    challenge.consumed_at = now
    challenge.password_hash = None
    session = create_session(db, user)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        if challenge.purpose == "register" and db.scalar(
            select(User.id).where(User.email == email)
        ) is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, EMAIL_TAKEN) from error
        raise

    return session


def cleanup_auth_records(db: Session) -> None:
    now = datetime.now(UTC)
    db.execute(delete(AuthChallenge).where(AuthChallenge.created_at <= now - CHALLENGE_TTL))
    db.execute(delete(AuthSendLimit).where(AuthSendLimit.window_started_at <= now - SEND_WINDOW))
    db.execute(delete(AuthSession).where(AuthSession.expires_at <= now))
    db.commit()

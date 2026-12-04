from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import (
    clear_session_cookie,
    get_current_user,
    require_frontend_request,
    session_cookie,
)
from app.core.config import settings
from app.core.db import get_db
from app.core.security import (
    SESSION_COOKIE,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.models.auth_challenge import AuthChallenge
from app.models.roles import Role
from app.models.user import User
from app.schemas.user import (
    AuthChallengeRead,
    AuthChallengeRequest,
    AuthVerify,
    UserLogin,
    UserRead,
    UserRegister,
)
from app.services import auth_sessions, email_auth

router = APIRouter(prefix="/auth", tags=["auth"])
Db = Annotated[Session, Depends(get_db)]


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


@router.post("/register", status_code=status.HTTP_202_ACCEPTED)
def register(data: UserRegister, request: Request, db: Db) -> AuthChallengeRead:
    if db.scalar(select(User.id).where(User.email == data.email)) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, email_auth.EMAIL_TAKEN)
    role = db.scalar(select(Role).where(Role.role_name == data.role))
    if role is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Указанная роль не найдена")
    challenge = AuthChallenge(
        email=data.email,
        purpose="register",
        name=data.name,
        password_hash=hash_password(data.password),
        role_id=role.role_id,
    )
    return email_auth.issue_code(db, challenge, _client_ip(request))


@router.post("/login", status_code=status.HTTP_202_ACCEPTED)
def login(data: UserLogin, request: Request, db: Db) -> AuthChallengeRead:
    user = db.scalar(select(User).where(User.email == data.email))
    if user is None or not verify_password(data.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Неверный email или пароль")
    challenge = AuthChallenge(email=user.email, purpose="login", user_id=user.id)
    return email_auth.issue_code(db, challenge, _client_ip(request))


@router.post("/resend", status_code=status.HTTP_202_ACCEPTED)
def resend(data: AuthChallengeRequest, request: Request, db: Db) -> AuthChallengeRead:
    return email_auth.resend_code(db, data.challenge_id, _client_ip(request))


@router.post(
    "/verify", status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_frontend_request)],
)
def verify(data: AuthVerify, response: Response, db: Db) -> None:
    session = email_auth.verify_code(db, data.challenge_id, data.code)
    response.set_cookie(
        SESSION_COOKIE,
        create_access_token(session.user_id, session.id, session.expires_at),
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="lax",
        max_age=settings.access_token_expire_minutes * 60,
    )
    response.headers["Cache-Control"] = "no-store"


@router.post(
    "/logout", status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_frontend_request)],
)
def logout(
    response: Response,
    token: Annotated[str | None, Depends(session_cookie)],
    db: Db,
) -> None:
    claims = decode_access_token(token) if token else None
    if claims is not None:
        auth_sessions.revoke_session(db, claims)
    clear_session_cookie(response)
    response.headers["Cache-Control"] = "no-store"


@router.get("/me", response_model=UserRead)
def get_me(current_user: Annotated[User, Depends(get_current_user)], response: Response) -> User:
    response.headers["Cache-Control"] = "no-store"
    return current_user

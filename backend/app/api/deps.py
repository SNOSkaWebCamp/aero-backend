from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, HTTPException, Request, Response, status
from fastapi.security import APIKeyCookie
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.db import get_db
from app.core.security import SESSION_COOKIE, decode_access_token
from app.models.auth_session import AuthSession
from app.models.user import User

session_cookie = APIKeyCookie(name=SESSION_COOKIE, auto_error=False)


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(
        SESSION_COOKIE, secure=settings.session_cookie_secure, httponly=True, samesite="lax"
    )


def _session_error(detail: str) -> HTTPException:
    response = Response()
    clear_session_cookie(response)
    return HTTPException(
        status.HTTP_401_UNAUTHORIZED, detail,
        headers={"Set-Cookie": response.headers["Set-Cookie"], "Cache-Control": "no-store"},
    )


def require_frontend_request(request: Request) -> None:
    # Browsers preflight this header on cross-origin writes to the cookie-authenticated API.
    if request.headers.get("X-Aero-Request") != "1":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Запрос не прошёл проверку CSRF")


def get_current_user(
    request: Request,
    token: Annotated[str | None, Depends(session_cookie)],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    if token is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Требуется авторизация")
    claims = decode_access_token(token)
    if claims is None:
        raise _session_error("Недействительная или просроченная сессия")
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        require_frontend_request(request)

    user = db.scalar(
        select(User)
        .join(AuthSession, AuthSession.user_id == User.id)
        .options(joinedload(User.role))
        .where(
            User.id == claims.user_id,
            AuthSession.id == claims.session_id,
            AuthSession.revoked_at.is_(None),
            AuthSession.expires_at > func.now(),
        )
    )
    if user is None:
        raise _session_error("Недействительная или просроченная сессия")
    return user


def require_roles(*allowed_roles: str) -> Callable[[User], User]:
    def role_checker(current_user: Annotated[User, Depends(get_current_user)]) -> User:
        if current_user.role.role_name not in allowed_roles:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, "Недостаточно прав для выполнения действия"
            )
        return current_user

    return role_checker

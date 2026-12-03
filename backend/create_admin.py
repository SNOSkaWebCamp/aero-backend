import sys
from getpass import GetPassWarning, getpass
from warnings import catch_warnings, simplefilter

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.db import SessionLocal
from app.core.security import hash_password
from app.models.roles import Role
from app.models.user import User
from app.schemas.user import UserCreate


def create_admin(db: Session, data: UserCreate) -> User:
    role = db.scalar(select(Role).where(Role.role_name == "admin"))
    if role is None:
        raise ValueError("Роль admin отсутствует. Выполните alembic upgrade head.")

    user = User(
        email=data.email,
        name=data.name,
        password_hash=hash_password(data.password),
        role=role,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        if db.scalar(select(User.id).where(User.email == data.email)) is not None:
            raise ValueError("Пользователь с таким email уже существует.") from error
        raise
    return user


def main() -> None:
    if not sys.stdin.isatty():
        raise SystemExit("Запустите команду в интерактивном терминале.")

    try:
        email = input("Email администратора: ").strip()
        name = input("Имя администратора: ").strip()
        with catch_warnings():
            simplefilter("error", GetPassWarning)
            password = getpass("Пароль: ")
            confirmation = getpass("Повторите пароль: ")
    except (EOFError, GetPassWarning, KeyboardInterrupt):
        raise SystemExit("\nВвод прерван.") from None

    if password != confirmation:
        raise SystemExit("Пароли не совпадают.")

    try:
        data = UserCreate(email=email, name=name, password=password)
    except ValidationError as error:
        invalid_fields = ", ".join(
            str(field["loc"][0]) for field in error.errors(include_input=False)
        )
        raise SystemExit(f"Проверьте поля: {invalid_fields}.") from None

    try:
        with SessionLocal() as db:
            create_admin(db, data)
    except ValueError as error:
        raise SystemExit(str(error)) from None

    print(f"Создан администратор {data.email}.")


if __name__ == "__main__":
    main()

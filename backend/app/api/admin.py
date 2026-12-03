import uuid
from hashlib import sha256
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_roles
from app.core.db import get_db
from app.models.booking import Booking
from app.models.equipment import Category, Equipment
from app.models.roles import Role
from app.models.user import User
from app.schemas.equipment import EquipmentListResponse
from app.schemas.user import RoleRead

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_roles("admin"))],
)


class RoleUpdate(BaseModel):
    role: Literal["renter", "owner", "admin"]


class CategoryCreate(BaseModel):
    name: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=2, max_length=100, pattern=r"^[^\x00]+$"
        ),
    ]


class VisibilityUpdate(BaseModel):
    is_active: bool


class AdminRoleRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    role: RoleRead


class AdminUserRead(AdminRoleRead):
    full_name: str = Field(validation_alias="name")


@router.get("/stats")
def get_stats(db: Annotated[Session, Depends(get_db)]):
    return {
        "users": db.scalar(select(func.count(User.id))) or 0,
        "equipment": db.scalar(select(func.count(Equipment.id))) or 0,
        "categories": db.scalar(select(func.count(Category.id))) or 0,
        "bookings": db.scalar(select(func.count(Booking.id))) or 0,
    }


@router.get("/users", response_model=list[AdminUserRead])
def list_users(db: Annotated[Session, Depends(get_db)]):
    return db.scalars(
        select(User).options(joinedload(User.role)).order_by(User.created_at.desc(), User.id)
    ).all()


@router.patch("/users/{user_id}/role", response_model=AdminRoleRead)
def update_user_role(
    user_id: uuid.UUID,
    payload: RoleUpdate,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    if user_id == current_user.id and payload.role != "admin":
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Нельзя снять права администратора с самого себя",
        )
    user = db.get(User, user_id, with_for_update=True)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Пользователь не найден")

    role = db.scalar(select(Role).where(Role.role_name == payload.role))
    if role is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Роль не найдена")
    user.role = role
    db.commit()
    return user


@router.post("/categories", status_code=status.HTTP_201_CREATED)
def create_category(
    payload: CategoryCreate,
    db: Annotated[Session, Depends(get_db)],
):
    same_name = db.scalar(
        select(Category.id).where(func.lower(Category.name) == func.lower(payload.name)).limit(1)
    )
    if same_name is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Категория уже существует")
    # A stable slug handles Cyrillic names and concurrent requests for the same category.
    slug = "cat-" + sha256(payload.name.casefold().encode()).hexdigest()
    category = Category(name=payload.name, slug=slug)
    db.add(category)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        if getattr(error.orig, "sqlstate", None) == "23505":
            raise HTTPException(status.HTTP_409_CONFLICT, "Категория уже существует") from error
        raise
    return {"id": category.id, "name": category.name}


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(
    category_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
):
    category = db.get(Category, category_id, with_for_update=True)
    if category is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Категория не найдена")
    in_use = db.scalar(
        select(func.count(Equipment.id)).where(Equipment.category_id == category_id)
    )
    if in_use:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Нельзя удалить категорию, пока в ней есть техника",
        )
    db.delete(category)
    db.commit()


@router.get("/equipment", response_model=EquipmentListResponse)
def list_equipment(
    db: Annotated[Session, Depends(get_db)],
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=100)] = 20,
):
    total = db.scalar(select(func.count(Equipment.id))) or 0
    items = db.scalars(
        select(Equipment)
        .order_by(Equipment.created_at.desc(), Equipment.id.desc())
        .offset((page - 1) * size)
        .limit(size)
    ).all()
    return EquipmentListResponse(items=items, total=total, page=page, size=size)


@router.patch("/equipment/{equipment_id}/toggle-active")
def toggle_equipment_active(
    equipment_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    payload: VisibilityUpdate | None = None,
):
    equipment = db.get(Equipment, equipment_id, with_for_update=True)
    if equipment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Техника не найдена")
    equipment.is_active = not equipment.is_active if payload is None else payload.is_active
    db.commit()
    return {"id": equipment.id, "is_active": equipment.is_active}

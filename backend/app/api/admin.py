import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.db import get_db
from app.models.booking import Booking
from app.models.equipment import Category, Equipment
from app.models.user import User

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_roles("admin"))],
)


class RoleUpdate(BaseModel):
    role: Literal["renter", "owner", "admin"]


class CategoryCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)


@router.get("/stats")
def get_stats(db: Annotated[Session, Depends(get_db)]):
    return {
        "users": db.scalar(select(func.count(User.id))) or 0,
        "equipment": db.scalar(select(func.count(Equipment.id))) or 0,
        "categories": db.scalar(select(func.count(Category.id))) or 0,
        "bookings": db.scalar(select(func.count(Booking.id))) or 0,
    }


@router.get("/users")
def list_users(db: Annotated[Session, Depends(get_db)]):
    users = db.scalars(select(User).order_by(User.created_at.desc())).all()
    return [
        {
            "id": u.id,
            "email": u.email,
            "full_name": u.full_name,
            "role": u.role,
        }
        for u in users
    ]


@router.patch("/users/{user_id}/role")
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
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Пользователь не найден")

    user.role = payload.role
    db.commit()
    db.refresh(user)
    return {"id": user.id, "email": user.email, "role": user.role}


@router.post("/categories", status_code=status.HTTP_201_CREATED)
def create_category(
    payload: CategoryCreate,
    db: Annotated[Session, Depends(get_db)],
):
    exists = db.scalar(select(Category).where(Category.name == payload.name))
    if exists:
        raise HTTPException(status.HTTP_409_CONFLICT, "Категория уже существует")
    category = Category(name=payload.name)
    db.add(category)
    db.commit()
    db.refresh(category)
    return {"id": category.id, "name": category.name}


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(
    category_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
):
    category = db.get(Category, category_id)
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


@router.patch("/equipment/{equipment_id}/toggle-active")
def toggle_equipment_active(
    equipment_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
):
    equipment = db.get(Equipment, equipment_id)
    if equipment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Техника не найдена")
    equipment.is_active = not equipment.is_active
    db.commit()
    db.refresh(equipment)
    return {"id": equipment.id, "is_active": equipment.is_active}
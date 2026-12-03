import uuid
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, exists, func, select
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.db import get_db
from app.models.booking import Booking
from app.models.equipment import Category, Equipment
from app.models.user import User
from app.schemas.equipment import (
    BusyDateRange,
    CategoryRead,
    EquipmentCreate,
    EquipmentListResponse,
    EquipmentRead,
    EquipmentUpdate,
)

router = APIRouter(prefix="/equipment", tags=["equipment"])

BLOCKING_STATUSES = ("sent", "confirmed", "active", "dispute")


@router.get("/categories", response_model=list[CategoryRead])
def list_categories(db: Session = Depends(get_db)):
    return db.scalars(select(Category).order_by(Category.name)).all()


@router.get("", response_model=EquipmentListResponse)
def list_equipment(
    q: str | None = Query(default=None),
    category_id: uuid.UUID | None = Query(default=None),
    min_price: Decimal | None = Query(default=None, ge=0),
    max_price: Decimal | None = Query(default=None, ge=0),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    if (date_from is None) != (date_to is None):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Укажите обе даты: date_from и date_to",
        )
    if date_from and date_to and date_to < date_from:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="date_to не может быть раньше date_from",
        )

    stmt = select(Equipment).where(Equipment.is_active.is_(True))

    if q:
        stmt = stmt.where(Equipment.title.ilike(f"%{q.strip()}%"))
    if category_id:
        stmt = stmt.where(Equipment.category_id == category_id)
    if min_price is not None:
        stmt = stmt.where(Equipment.price_per_day >= min_price)
    if max_price is not None:
        stmt = stmt.where(Equipment.price_per_day <= max_price)
    if date_from and date_to:
        overlapping = exists(
            select(Booking.id).where(
                and_(
                    Booking.equipment_id == Equipment.id,
                    Booking.start_date <= date_to,
                    Booking.end_date >= date_from,
                    Booking.status.in_(BLOCKING_STATUSES),
                )
            )
        )
        stmt = stmt.where(~overlapping)

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    items = db.scalars(
        stmt.order_by(Equipment.created_at.desc())
        .offset((page - 1) * size)
        .limit(size)
    ).all()

    return EquipmentListResponse(items=items, total=total, page=page, size=size)


@router.get("/my", response_model=list[EquipmentRead])
def list_my_equipment(
    current_user: User = Depends(require_roles("owner")),
    db: Session = Depends(get_db),
):
    return db.scalars(
        select(Equipment)
        .where(Equipment.owner_id == current_user.id)
        .order_by(Equipment.created_at.desc())
    ).all()


@router.get("/{equipment_id}", response_model=EquipmentRead)
def get_equipment(equipment_id: uuid.UUID, db: Session = Depends(get_db)):
    equipment = db.get(Equipment, equipment_id)
    if not equipment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Техника не найдена",
        )
    return equipment


@router.get("/{equipment_id}/busy-ranges", response_model=list[BusyDateRange])
def get_busy_dates(equipment_id: uuid.UUID, db: Session = Depends(get_db)):
    if not db.get(Equipment, equipment_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Техника не найдена",
        )

    return db.scalars(
        select(Booking)
        .where(
            and_(
                Booking.equipment_id == equipment_id,
                Booking.status.in_(BLOCKING_STATUSES),
                Booking.end_date >= date.today(),
            )
        )
        .order_by(Booking.start_date)
    ).all()


@router.post("", response_model=EquipmentRead, status_code=status.HTTP_201_CREATED)
def create_equipment(
    data: EquipmentCreate,
    current_user: User = Depends(require_roles("owner")),
    db: Session = Depends(get_db),
):
    if not db.get(Category, data.category_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Категория не найдена",
        )

    equipment = Equipment(**data.model_dump(), owner_id=current_user.id)
    db.add(equipment)
    db.commit()
    db.refresh(equipment)
    return equipment


@router.patch("/{equipment_id}", response_model=EquipmentRead)
def update_equipment(
    equipment_id: uuid.UUID,
    data: EquipmentUpdate,
    current_user: User = Depends(require_roles("owner")),
    db: Session = Depends(get_db),
):
    equipment = db.get(Equipment, equipment_id)
    if not equipment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Техника не найдена",
        )
    if equipment.owner_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Можно редактировать только свою технику",
        )

    update_data = data.model_dump(exclude_unset=True)
    if "category_id" in update_data and not db.get(Category, update_data["category_id"]):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Категория не найдена",
        )

    for field, value in update_data.items():
        setattr(equipment, field, value)

    db.commit()
    db.refresh(equipment)
    return equipment
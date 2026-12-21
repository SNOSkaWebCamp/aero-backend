import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.api.deps import get_current_user, require_roles
from app.core.db import get_db
from app.kafka import build_booking_event, publish_booking_event
from app.models.booking import Booking
from app.models.equipment import Equipment
from app.models.user import User
from app.schemas.booking import BookingCreate, BookingRead, BookingStatusChange
from app.services import booking_service

router = APIRouter(prefix="/bookings", tags=["bookings"])
owner_router = APIRouter(prefix="/owner", tags=["owner bookings"])


def _get_booking_with_access(
    db: Session,
    booking_id: uuid.UUID,
    current_user: User,
    *,
    lock: bool = False,
) -> Booking:
    statement = (
        select(Booking)
        .options(
            joinedload(Booking.equipment),
            joinedload(Booking.renter),
            selectinload(Booking.status_history),
        )
        .where(Booking.id == booking_id)
    )
    if lock:
        statement = statement.with_for_update(of=Booking)
    booking = db.scalar(statement)
    if not booking:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Заявка не найдена",
        )

    role_name = current_user.role.role_name
    is_participant = (
        role_name == "admin"
        or booking.renter_id == current_user.id
        or booking.equipment.owner_id == current_user.id
    )
    if not is_participant:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Нет доступа к этой заявке",
        )

    return booking


@router.post("", response_model=BookingRead, status_code=status.HTTP_201_CREATED)
def create_booking(
    data: BookingCreate,
    current_user: User = Depends(require_roles("renter")),
    db: Session = Depends(get_db),
):
    booking = booking_service.create_booking(db=db, data=data, renter=current_user)
    db.commit()
    publish_booking_event(build_booking_event(booking, event_type="booking.created"))
    return _get_booking_with_access(db, booking.id, current_user)


@router.get("", response_model=list[BookingRead])
def list_bookings(
    current_user: Annotated[User, Depends(require_roles("renter", "owner", "admin"))],
    db: Annotated[Session, Depends(get_db)],
    booking_status: Annotated[str | None, Query(alias="status")] = None,
):
    stmt = select(Booking).options(
        joinedload(Booking.renter), selectinload(Booking.status_history)
    )
    role_name = current_user.role.role_name

    if role_name == "renter":
        stmt = stmt.where(Booking.renter_id == current_user.id)
    elif role_name == "owner":
        stmt = stmt.join(Equipment).where(Equipment.owner_id == current_user.id)

    if booking_status:
        stmt = stmt.where(Booking.status == booking_status)

    return db.scalars(stmt.order_by(Booking.created_at.desc())).all()


@owner_router.get("/requests", response_model=list[BookingRead])
def list_owner_requests(
    current_user: User = Depends(require_roles("owner")),
    db: Session = Depends(get_db),
):
    return list_bookings(booking_status=None, current_user=current_user, db=db)


@router.get("/{booking_id}", response_model=BookingRead)
def get_booking(
    booking_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _get_booking_with_access(db, booking_id, current_user)


@router.post("/{booking_id}/status", response_model=BookingRead)
@router.patch("/{booking_id}/status", response_model=BookingRead)
def change_booking_status(
    booking_id: uuid.UUID,
    data: BookingStatusChange,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = _get_booking_with_access(db, booking_id, current_user, lock=True)
    from_status = booking.status
    booking_service.change_status(
        db=db,
        booking=booking,
        to_status=data.to_status,
        actor_role=current_user.role.role_name,
        user_id=current_user.id,
        comment=data.comment,
        cancel_reason=data.cancel_reason,
        deposit_resolution=data.deposit_resolution,
    )
    db.commit()
    publish_booking_event(
        build_booking_event(
            booking,
            event_type="booking.status_changed",
            from_status=from_status,
        )
    )
    db.expire(booking, ["status_history"])
    return _get_booking_with_access(db, booking.id, current_user)

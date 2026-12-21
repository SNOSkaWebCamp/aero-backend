import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import and_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.kafka import build_booking_event, publish_booking_event
from app.models.booking import Booking, BookingStatusHistory
from app.models.equipment import Equipment
from app.models.user import User
from app.schemas.booking import BookingCreate

BLOCKING_STATUSES = ("sent", "confirmed", "active", "dispute")


TRANSITIONS: dict[tuple[str, str], set[str]] = {
    ("sent", "confirmed"): {"owner"},
    ("sent", "cancelled"): {"owner", "renter", "system"},
    ("confirmed", "active"): {"owner"},
    ("confirmed", "cancelled"): {"owner", "renter", "system"},
    ("active", "completed"): {"owner"},
    ("active", "dispute"): {"owner", "renter"},
    ("dispute", "completed"): {"admin"},
}


def create_booking(db: Session, data: BookingCreate, renter: User) -> Booking:
    equipment = db.get(Equipment, data.equipment_id)
    if not equipment or not equipment.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Техника не найдена или недоступна для бронирования",
        )

    if equipment.owner_id == renter.id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Нельзя бронировать собственную технику",
        )

    days = (data.end_date - data.start_date).days + 1
    if days > settings.max_rental_days:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Максимальный срок аренды — {settings.max_rental_days} суток",
        )

    total_price = equipment.price_per_day * days
    expires_at = datetime.now(timezone.utc) + timedelta(hours=settings.confirm_ttl_hours)

    booking = Booking(
        equipment_id=equipment.id,
        renter_id=renter.id,
        start_date=data.start_date,
        end_date=data.end_date,
        days=days,
        price_per_day=equipment.price_per_day,
        total_price=total_price,
        deposit_amount=equipment.deposit,
        deposit_status="none",
        status="sent",
        expires_at=expires_at,
    )

    try:
        db.add(booking)
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Эти даты уже заняты",
        )

    db.add(
        BookingStatusHistory(
            booking_id=booking.id,
            from_status=None,
            to_status="sent",
            changed_by=renter.id,
        )
    )
    return booking


def _resolve_cancel_reason(
    from_status: str,
    actor_role: str,
    cancel_reason: str | None,
) -> str:
    if cancel_reason:
        return cancel_reason
    if actor_role == "system":
        return "expired"
    if actor_role == "renter":
        return "cancelled_by_renter"
    if actor_role == "owner":
        return "rejected_by_owner" if from_status == "sent" else "cancelled_by_owner"
    return "cancelled_by_owner"


def change_status(
    db: Session,
    booking: Booking,
    to_status: str,
    actor_role: str,
    user_id: uuid.UUID | None,
    comment: str | None = None,
    cancel_reason: str | None = None,
    deposit_resolution: str | None = None,
) -> Booking:
    if (
        (actor_role == "owner" and user_id != booking.equipment.owner_id)
        or (actor_role == "renter" and user_id != booking.renter_id)
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Текущая роль не соответствует вашей стороне в заявке",
        )

    from_status = booking.status
    allowed_roles = TRANSITIONS.get((from_status, to_status), set())
    if actor_role not in allowed_roles:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Недопустимый переход статуса",
        )

    if to_status == "dispute" and (not comment or not comment.strip()):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Опишите причину спора",
        )

    has_deposit = booking.deposit_amount > 0

    if to_status == "confirmed" and has_deposit:
        booking.deposit_status = "pending"
    elif to_status == "active" and has_deposit:
        booking.deposit_status = "held"
    elif to_status == "completed":
        if from_status == "dispute":
            if not comment or not comment.strip():
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Укажите комментарий к решению по спору",
                )
            if has_deposit and not deposit_resolution:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Укажите решение по залогу: returned или withheld",
                )
            if has_deposit and deposit_resolution:
                booking.deposit_status = deposit_resolution
        elif has_deposit:
            booking.deposit_status = "returned"
    elif to_status == "cancelled":
        booking.cancel_reason = _resolve_cancel_reason(from_status, actor_role, cancel_reason)

    db.add(
        BookingStatusHistory(
            booking_id=booking.id,
            from_status=from_status,
            to_status=to_status,
            changed_by=user_id,
            comment=comment,
        )
    )
    booking.status = to_status
    return booking


def expire_stale_bookings(db: Session) -> int:
    now = datetime.now(timezone.utc)
    today = date.today()

    stale_sent = db.scalars(
        select(Booking).where(
            and_(
                Booking.status == "sent",
                Booking.expires_at.is_not(None),
                Booking.expires_at <= now,
            )
        )
    ).all()

    stale_confirmed = db.scalars(
        select(Booking).where(
            and_(
                Booking.status == "confirmed",
                Booking.start_date < today,
            )
        )
    ).all()

    expired_bookings = [*stale_sent, *stale_confirmed]
    expired_events = []
    for booking in expired_bookings:
        from_status = booking.status
        change_status(
            db=db,
            booking=booking,
            to_status="cancelled",
            actor_role="system",
            user_id=None,
            comment="Автоматическая отмена по истечении срока",
            cancel_reason="expired",
        )
        expired_events.append(
            build_booking_event(
                booking,
                event_type="booking.status_changed",
                from_status=from_status,
            )
        )

    if expired_bookings:
        db.commit()
        for event in expired_events:
            publish_booking_event(event)

    return len(expired_bookings)

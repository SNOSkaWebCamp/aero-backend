from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Booking

BLOCKING_STATUSES = ("sent", "confirmed", "active", "dispute")


def get_busy_ranges(
    db: Session, equipment_id: int, date_from: date, date_to: date | None = None
):
    query = (
        select(Booking.start_date, Booking.end_date)
        .where(
            Booking.equipment_id == equipment_id,
            Booking.status.in_(BLOCKING_STATUSES),
            Booking.end_date >= date_from,
        )
        .order_by(Booking.start_date)
    )
    if date_to is not None:
        query = query.where(Booking.start_date <= date_to)
    return db.execute(query).all()
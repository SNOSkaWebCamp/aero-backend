from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.models import Equipment
from app.schemas.booking import BusyRange
from app.services.booking_service import get_busy_ranges

router = APIRouter(prefix="/equipment", tags=["equipment"])


@router.get("/{equipment_id}/busy-dates", response_model=list[BusyRange])
def busy_dates(
    equipment_id: int,
    date_from: date | None = None,
    date_to: date | None = None,
    db: Session = Depends(get_db),
):
    if db.get(Equipment, equipment_id) is None:
        raise HTTPException(404, "Техника не найдена")
    rows = get_busy_ranges(db, equipment_id, date_from or date.today(), date_to)
    return [BusyRange(start_date=r.start_date, end_date=r.end_date) for r in rows]
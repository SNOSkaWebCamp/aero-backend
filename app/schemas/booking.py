import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from pydantic import BaseModel, ConfigDict, model_validator


MAX_BOOKING_DAYS = 14

class BusyRange(BaseModel):
    start_date: date
    end_date: date

class BookingCreate(BaseModel):
    equipment_id: uuid.UUID
    start_date: date
    end_date: date

    @model_validator(mode="after")
    def validate_dates(self) -> "BookingCreate":
        if self.start_date < date.today():
            raise ValueError("Дата начала аренды не может быть в прошлом")
        if self.end_date < self.start_date:
            raise ValueError("Дата окончания не может быть раньше даты начала")
        days = (self.end_date - self.start_date).days + 1
        if days > MAX_BOOKING_DAYS:
            raise ValueError(f"Максимальный срок аренды — {MAX_BOOKING_DAYS} суток")
        return self


class BookingStatusChange(BaseModel):
    to_status: Literal["confirmed", "active", "completed", "dispute", "cancelled"]
    comment: str | None = None
    cancel_reason: Literal[
        "rejected_by_owner",
        "cancelled_by_renter",
        "cancelled_by_owner",
        "expired",
    ] | None = None
    deposit_resolution: Literal["returned", "withheld"] | None = None

    @model_validator(mode="after")
    def validate_transition_fields(self) -> "BookingStatusChange":
        if self.to_status == "dispute" and (not self.comment or not self.comment.strip()):
            raise ValueError("Для открытия спора комментарий обязателен")
        return self


class BookingStatusHistoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    from_status: str | None
    to_status: str
    changed_by: uuid.UUID | None
    comment: str | None
    created_at: datetime


class BookingRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    equipment_id: uuid.UUID
    renter_id: uuid.UUID
    start_date: date
    end_date: date
    days: int
    price_per_day: Decimal
    total_price: Decimal
    deposit_amount: Decimal
    deposit_status: str
    status: str
    cancel_reason: str | None
    expires_at: datetime | None
    created_at: datetime
    updated_at: datetime
    status_history: list[BookingStatusHistoryRead] = []
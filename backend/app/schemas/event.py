from datetime import datetime, timezone
from decimal import Decimal
from typing import Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, Field


class BookingEvent(BaseModel):
    event_id: UUID = Field(default_factory=uuid4)

    event_type: Literal[
        "booking.created",
        "booking.status_changed",
    ]

    event_version: int = 1

    occurred_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc)
    )

    booking_id: UUID
    equipment_id: UUID

    from_status: str | None = None
    to_status: str

    days: int
    total_price: Decimal
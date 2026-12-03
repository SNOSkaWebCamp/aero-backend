import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    UUID,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ExcludeConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.models.history import BookingStatusHistory

if TYPE_CHECKING:
    from app.models.equipment import Equipment
    from app.models.user import User


__all__ = ["Booking", "BookingStatusHistory"]


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (
        CheckConstraint("end_date >= start_date", name="ck_bookings_dates_valid"),
        ExcludeConstraint(
            (text("equipment_id"), "="),
            (text("daterange(start_date, end_date + 1, '[)')"), "&&"),
            where=text("status IN ('sent', 'confirmed', 'active', 'dispute')"),
            using="gist",
            name="excl_bookings_no_overlap",
        ),
        Index("ix_bookings_equipment_status", "equipment_id", "status"),
        Index("ix_bookings_renter_status", "renter_id", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    equipment_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("equipment.id"), nullable=False
    )
    renter_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    days: Mapped[int] = mapped_column(Integer, nullable=False)
    price_per_day: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    total_price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    deposit_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    deposit_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="none"
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="sent")
    cancel_reason: Mapped[str | None] = mapped_column(String(50), nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    equipment: Mapped["Equipment"] = relationship(
        back_populates="bookings", lazy="selectin"
    )
    renter: Mapped["User"] = relationship(foreign_keys=[renter_id])
    status_history: Mapped[list["BookingStatusHistory"]] = relationship(
        back_populates="booking", order_by="BookingStatusHistory.created_at"
    )

    @property
    def equipment_title(self) -> str:
        return self.equipment.title if self.equipment else str(self.equipment_id)

    @property
    def renter_name(self) -> str | None:
        return self.renter.name if self.renter else None

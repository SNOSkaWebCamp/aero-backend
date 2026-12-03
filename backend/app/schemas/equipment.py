import uuid
from datetime import date, datetime
from decimal import Decimal
from pydantic import BaseModel, ConfigDict, Field

from app.schemas.image import EquipmentImageRead


class CategoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    slug: str


class EquipmentCreate(BaseModel):
    category_id: uuid.UUID
    title: str = Field(min_length=1, max_length=255)
    description: str | None = None
    price_per_day: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    deposit: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=10, decimal_places=2)


class EquipmentUpdate(BaseModel):
    category_id: uuid.UUID | None=None
    title: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = None
    price_per_day: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    deposit: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    is_active: bool | None = None


class EquipmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    owner_id: uuid.UUID
    category_id: uuid.UUID
    title: str
    description: str | None
    price_per_day: Decimal
    deposit: Decimal
    is_active: bool
    created_at: datetime
    images: list[EquipmentImageRead] = Field(default_factory=list)


class EquipmentListResponse(BaseModel):
    items: list[EquipmentRead]
    total: int
    page: int
    size: int


class BusyDateRange(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    start_date: date
    end_date: date

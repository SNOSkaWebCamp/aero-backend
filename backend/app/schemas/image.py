import uuid

from pydantic import BaseModel, ConfigDict, Field, computed_field


class EquipmentImageRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    position: int
    filename: str = Field(exclude=True)

    @computed_field
    @property
    def url(self) -> str:
        return f"/uploads/equipment/{self.filename}"

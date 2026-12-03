import uuid
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.config import settings
from app.core.db import get_db
from app.models.equipment import Equipment
from app.models.equipment_image import EquipmentImage
from app.models.user import User
from app.schemas.image import EquipmentImageRead

router = APIRouter(prefix="/equipment", tags=["images"])

IMAGE_DIR = Path(settings.upload_dir) / "equipment"
IMAGE_DIR.mkdir(parents=True, exist_ok=True)

def detect_extension(data: bytes) -> str | None:
    """Определяет тип по первым байтам файла, а не по имени и заголовку клиента."""
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def _get_own_equipment(db: Session, equipment_id: uuid.UUID, user: User) -> Equipment:
    equipment = db.get(Equipment, equipment_id)
    if equipment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Техника не найдена")
    if equipment.owner_id != user.id:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Фото можно менять только у своей техники"
        )
    return equipment


@router.post(
    "/{equipment_id}/images",
    response_model=EquipmentImageRead,
    status_code=status.HTTP_201_CREATED,
)
def upload_image(
    equipment_id: uuid.UUID,
    file: Annotated[UploadFile, File()],
    current_user: Annotated[User, Depends(require_roles("owner"))],
    db: Annotated[Session, Depends(get_db)],
):
    equipment = _get_own_equipment(db, equipment_id, current_user)

    count, last_position = db.execute(
        select(
            func.count(EquipmentImage.id),
            func.coalesce(func.max(EquipmentImage.position), -1),
        ).where(EquipmentImage.equipment_id == equipment.id)
    ).one()
    if count >= settings.max_images_per_equipment:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Максимум фото на объявление: {settings.max_images_per_equipment}",
        )

    limit = settings.max_upload_mb * 1024 * 1024
    data = file.file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            f"Файл больше {settings.max_upload_mb} МБ",
        )
    extension = detect_extension(data)
    if extension is None:
        raise HTTPException(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            "Допустимы только изображения JPEG, PNG и WebP",
        )

    IMAGE_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}.{extension}"
    path = IMAGE_DIR / filename
    path.write_bytes(data)

    image = EquipmentImage(
        equipment_id=equipment.id, filename=filename, position=last_position + 1
    )
    db.add(image)
    try:
        db.commit()
    except Exception:
        db.rollback()
        path.unlink(missing_ok=True)
        raise
    db.refresh(image)
    return EquipmentImageRead.model_validate(image)


@router.delete(
    "/{equipment_id}/images/{image_id}", status_code=status.HTTP_204_NO_CONTENT
)
def delete_image(
    equipment_id: uuid.UUID,
    image_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_roles("owner"))],
    db: Annotated[Session, Depends(get_db)],
):
    equipment = _get_own_equipment(db, equipment_id, current_user)
    image = db.scalar(
        select(EquipmentImage).where(
            EquipmentImage.id == image_id, EquipmentImage.equipment_id == equipment.id
        )
    )
    if image is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Фото не найдено")

    path = IMAGE_DIR / image.filename
    db.delete(image)
    db.commit()
    path.unlink(missing_ok=True)

import uuid
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import SessionLocal
from app.core.security import hash_password
from app.models.equipment import Category, Equipment
from app.models.equipment_image import EquipmentImage
from app.models.roles import Role
from app.models.user import User
from seed_catalog import DEMO_ADMIN, DEMO_RENTER, EQUIPMENT_ITEMS, OWNER_ONE, OWNER_TWO, SeedEquipment

IMAGE_DIR = Path(settings.upload_dir) / "equipment"
SEED_IMAGE_DIR = Path(__file__).with_name("seed_images")
SEED_LOCK_KEY = 0x4145524F

USERS = [
    (OWNER_ONE, "Test1234!", "Алексей Владельцев", "owner"),
    (OWNER_TWO, "Test1234!", "Дмитрий Строев", "owner"),
    (DEMO_RENTER, "Test1234!", "Иван Арендаторов", "renter"),
    (DEMO_ADMIN, "Test1234!", "Администратор Системы", "admin"),
]


def seed_filename(stem: str) -> str:
    return f"seed_catalog_{stem}.webp"


def install_seed_images() -> None:
    stems = dict.fromkeys(stem for item in EQUIPMENT_ITEMS for stem in item.photos)
    assets = {stem: (SEED_IMAGE_DIR / f"{stem}.webp").read_bytes() for stem in stems}
    IMAGE_DIR.mkdir(parents=True, exist_ok=True)

    for stem, data in assets.items():
        path = IMAGE_DIR / seed_filename(stem)
        if path.is_file() and path.read_bytes() == data:
            continue
        temporary_path = path.with_suffix(".tmp")
        temporary_path.write_bytes(data)
        temporary_path.replace(path)


def get_or_create_user(
    db: Session, email: str, password: str, full_name: str, role_name: str
) -> User:
    user = db.scalar(select(User).where(User.email == email))
    if user:
        return user

    role_obj = db.scalar(select(Role).where(Role.role_name == role_name))
    if not role_obj:
        role_obj = Role(role_name=role_name)
        db.add(role_obj)
        db.flush()
    user = User(
        email=email,
        password_hash=hash_password(password),
        name=full_name,
        role_id=role_obj.role_id,
    )
    db.add(user)
    db.flush()
    return user


def get_or_create_category(db: Session, name: str) -> Category:
    category = db.scalar(select(Category).where(Category.name == name))
    if category:
        return category
    category = Category(name=name, slug=f"cat-{uuid.uuid4().hex[:8]}")
    db.add(category)
    db.flush()
    return category


def sync_seed_images(db: Session, equipment: Equipment, stems: tuple[str, ...]) -> None:
    gallery = equipment.images
    image_count = len(gallery)
    next_position = max((image.position for image in gallery), default=-1) + 1

    for stem in stems:
        filename = seed_filename(stem)
        seed_names = {f"seed_{stem}.{ext}" for ext in ("jpg", "png", "webp")}
        seed_names.add(filename)
        matches = [image for image in gallery if image.filename in seed_names]
        if matches:
            image, *duplicates = matches
            image.filename = filename
            for duplicate in duplicates:
                db.delete(duplicate)
            image_count -= len(duplicates)
        elif image_count < settings.max_images_per_equipment:
            db.add(
                EquipmentImage(
                    equipment_id=equipment.id,
                    filename=filename,
                    position=next_position,
                )
            )
            next_position += 1
            image_count += 1


def get_or_create_equipment(
    db: Session,
    item: SeedEquipment,
    users_by_email: dict[str, User],
    categories_by_name: dict[str, Category],
) -> Equipment:
    owner_id = users_by_email[item.owner_email].id
    equipment = db.scalar(
        select(Equipment)
        .where(Equipment.owner_id == owner_id, Equipment.title == item.title)
        .with_for_update()
    )
    if equipment is None:
        equipment = Equipment(
            owner_id=owner_id,
            category_id=categories_by_name[item.category].id,
            title=item.title,
            description=item.description,
            price_per_day=item.price_per_day,
            deposit=item.deposit,
            is_active=True,
        )
        db.add(equipment)
        db.flush()

    sync_seed_images(db, equipment, item.photos)
    return equipment


def main() -> None:
    with SessionLocal() as db:
        # Parallel seed runs must not create duplicate users, listings or image rows.
        db.execute(select(func.pg_advisory_xact_lock(SEED_LOCK_KEY)))
        install_seed_images()
        users_by_email = {
            email: get_or_create_user(db, email, password, full_name, role)
            for email, password, full_name, role in USERS
        }
        categories = dict.fromkeys(item.category for item in EQUIPMENT_ITEMS)
        categories_by_name = {
            name: get_or_create_category(db, name) for name in categories
        }
        for item in EQUIPMENT_ITEMS:
            get_or_create_equipment(db, item, users_by_email, categories_by_name)

        db.commit()

    print(f"Seed завершён: {len(EQUIPMENT_ITEMS)} объявлений, {len(categories)} категорий.")
    print("Тестовые аккаунты (пароль для всех: Test1234!):")
    for email, _, _, role in USERS:
        print(f"  [{role}] {email}")


if __name__ == "__main__":
    main()

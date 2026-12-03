import struct
import urllib.request
import uuid
import zlib
from decimal import Decimal
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import SessionLocal
from app.core.security import hash_password
from app.models.equipment import Category, Equipment
from app.models.equipment_image import EquipmentImage
from app.models.user import User
from app.models.roles import Role

IMAGE_DIR = Path(settings.upload_dir) / "equipment"

USERS = [
    ("owner1@aero.ru", "Test1234!", "Алексей Владельцев", "owner"),
    ("owner2@aero.ru", "Test1234!", "Дмитрий Строев", "owner"),
    ("renter@aero.ru", "Test1234!", "Иван Арендаторов", "renter"),
    ("admin@aero.ru", "Test1234!", "Администратор Системы", "admin"),
]

CATEGORIES = [
    "Электроинструмент",
    "Строительное оборудование",
    "Садовая техника",
    "Фото и видео",
    "Туризм и кемпинг",
]

EQUIPMENT_ITEMS = [
    {
        "owner_email": "owner1@aero.local",
        "category_name": "Электроинструмент",
        "title": "Перфоратор Bosch GBH 2-26 DRE",
        "description": "Надёжный перфоратор SDS-plus, 800 Вт, 3 режима работы. В комплекте кейс и набор буров.",
        "price_per_day": Decimal("900.00"),
        "deposit": Decimal("3000.00"),
        "images": [
            ("seed_bosch_drill_1", "https://picsum.photos/seed/bosch-drill-1/800/600", (52, 118, 189)),
            ("seed_bosch_drill_2", "https://picsum.photos/seed/bosch-drill-2/800/600", (38, 92, 150)),
        ],
    },
    {
        "owner_email": "owner1@aero.local",
        "category_name": "Электроинструмент",
        "title": "Шуруповёрт Makita DDF484 (2 АКБ)",
        "description": "Бесщёточный аккумуляторный шуруповёрт 18В, два аккумулятора 5 Ач и быстрая зарядка.",
        "price_per_day": Decimal("650.00"),
        "deposit": Decimal("2500.00"),
        "images": [
            ("seed_makita_driver_1", "https://picsum.photos/seed/makita-driver-1/800/600", (0, 148, 162)),
        ],
    },
    {
        "owner_email": "owner1@aero.local",
        "category_name": "Строительное оборудование",
        "title": "Виброплита Champion PC9045F",
        "description": "Бензиновая виброплита 90 кг для уплотнения песка, щебня и тротуарной плитки.",
        "price_per_day": Decimal("2200.00"),
        "deposit": Decimal("8000.00"),
        "images": [
            ("seed_compactor_1", "https://picsum.photos/seed/compactor-1/800/600", (214, 158, 46)),
            ("seed_compactor_2", "https://picsum.photos/seed/compactor-2/800/600", (180, 125, 32)),
        ],
    },
    {
        "owner_email": "owner2@aero.local",
        "category_name": "Строительное оборудование",
        "title": "Бензогенератор Hyundai HHY 3050F",
        "description": "Генератор 3 кВт, 220В, бак 15 л — хватает на 12 часов работы на объекте.",
        "price_per_day": Decimal("1800.00"),
        "deposit": Decimal("7000.00"),
        "images": [
            ("seed_generator_1", "https://picsum.photos/seed/generator-1/800/600", (64, 93, 148)),
        ],
    },
    {
        "owner_email": "owner2@aero.local",
        "category_name": "Садовая техника",
        "title": "Мотоблок Нева МБ2-КС",
        "description": "Бензиновый мотоблок с фрезами для вспашки участка. Перед выдачей заправлен.",
        "price_per_day": Decimal("1900.00"),
        "deposit": Decimal("6000.00"),
        "images": [
            ("seed_tiller_1", "https://picsum.photos/seed/tiller-1/800/600", (56, 142, 60)),
        ],
    },
    {
        "owner_email": "owner2@aero.local",
        "category_name": "Фото и видео",
        "title": "Камера Sony A7 IV + 24-70mm f/2.8",
        "description": "Полнокадровая беззеркалка для фото и видео 4K 60fps. В комплекте 2 батареи и карта 128 ГБ.",
        "price_per_day": Decimal("4500.00"),
        "deposit": Decimal("15000.00"),
        "images": [
            ("seed_sony_cam_1", "https://picsum.photos/seed/sony-cam-1/800/600", (45, 45, 52)),
            ("seed_sony_cam_2", "https://picsum.photos/seed/sony-cam-2/800/600", (72, 72, 82)),
        ],
    },
    {
        "owner_email": "owner1@aero.local",
        "category_name": "Туризм и кемпинг",
        "title": "Палатка 4-местная Tramp Lair 4",
        "description": "Двухслойная кемпинговая палатка с большим тамбуром и защитой от дождя 6000 мм.",
        "price_per_day": Decimal("1100.00"),
        "deposit": Decimal("4000.00"),
        "images": [
            ("seed_tent_1", "https://picsum.photos/seed/tent-1/800/600", (196, 86, 48)),
        ],
    },
]


def _detect_extension(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def _make_placeholder_png(
    color: tuple[int, int, int], width: int = 800, height: int = 600
) -> bytes:
    def chunk(chunk_type: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)

    raw_row = b"\x00" + bytes(color) * width
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw_row * height, level=9))
        + chunk(b"IEND", b"")
    )


def ensure_image_file(
    stem: str, source_url: str, fallback_color: tuple[int, int, int]
) -> str:
    IMAGE_DIR.mkdir(parents=True, exist_ok=True)
    for ext in ("jpg", "png", "webp"):
        existing = IMAGE_DIR / f"{stem}.{ext}"
        if existing.exists() and existing.stat().st_size > 0:
            return existing.name

    try:
        req = urllib.request.Request(source_url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = resp.read()
        ext = _detect_extension(data)
        if ext:
            filename = f"{stem}.{ext}"
            (IMAGE_DIR / filename).write_bytes(data)
            return filename
    except Exception:
        pass

    filename = f"{stem}.png"
    (IMAGE_DIR / filename).write_bytes(_make_placeholder_png(fallback_color))
    return filename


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
    generated_slug = f"cat-{uuid.uuid4().hex[:8]}"
    category = Category(name=name, slug=generated_slug)  # 👈 Передаем slug
    db.add(category)
    db.flush()
    return category

def get_or_create_equipment(
    db: Session,
    item: dict,
    users_by_email: dict[str, User],
    categories_by_name: dict[str, Category],
) -> Equipment:
    equipment = db.scalar(select(Equipment).where(Equipment.title == item["title"]))
    if not equipment:
        equipment = Equipment(
            owner_id=users_by_email[item["owner_email"]].id,
            category_id=categories_by_name[item["category_name"]].id,
            title=item["title"],
            description=item["description"],
            price_per_day=item["price_per_day"],
            deposit=item["deposit"],
            is_active=True,
        )
        db.add(equipment)
        db.flush()

    for position, (stem, url, color) in enumerate(item["images"]):
        filename = ensure_image_file(stem, url, color)
        exists_img = db.scalar(
            select(EquipmentImage).where(
                EquipmentImage.equipment_id == equipment.id,
                EquipmentImage.filename == filename,
            )
        )
        if not exists_img:
            db.add(
                EquipmentImage(
                    equipment_id=equipment.id,
                    filename=filename,
                    position=position,
                )
            )

    return equipment


def main() -> None:
    with SessionLocal() as db:
        users_by_email = {
            email: get_or_create_user(db, email, password, full_name, role)
            for email, password, full_name, role in USERS
        }
        categories_by_name = {
            name: get_or_create_category(db, name) for name in CATEGORIES
        }
        for item in EQUIPMENT_ITEMS:
            get_or_create_equipment(db, item, users_by_email, categories_by_name)

        db.commit()

    print(f"Seed завершён. Файлы картинок в: {IMAGE_DIR.resolve()}")
    print("Тестовые аккаунты (пароль для всех: Test1234!):")
    for email, _, _, role in USERS:
        print(f"  [{role}] {email}")


if __name__ == "__main__":
    main()
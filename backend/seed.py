"""Демо-данные для разработки.

Запуск: docker compose exec api python seed.py
Скрипт можно запускать повторно: уже созданное не дублируется.
Категории и роли берутся из миграций, сам скрипт их не создаёт.
"""

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import func, select

from app.core.db import SessionLocal
from app.core.security import hash_password
from app.models import (
    Booking,
    BookingStatusHistory,
    Category,
    Equipment,
    Role,
    User,
)

DEMO_PASSWORD = "demo-password-123"

# (email, имя, роль)
USERS = [
    ("owner@aero.test", "Олег Владелец", "owner"),
    ("owner2@aero.test", "Ирина Владелец", "owner"),
    ("renter@aero.test", "Роман Арендатор", "renter"),
]

# (название, slug категории, цена за день, залог, описание, опубликовано)
EQUIPMENT = [
    ("Генератор пены Antari FSM-50", "effects", "6500.00", "20000.00",
     "Пенная машина для вечеринок и фестивалей. В комплекте жидкость на 5 литров.", True),
    ("Квадрокоптер DJI Mavic 3 Pro", "drones", "9000.00", "80000.00",
     "Съёмка мероприятий с воздуха в 5.1K. Три аккумулятора и кейс.", True),
    ("Неоновая вывеска «OPEN»", "neon-decor", "2500.00", "8000.00", "", True),
    ("Дым-машина Antari Z-1500", "effects", "2800.00", "10000.00", "", True),
    ("Снежная машина Antari S-200", "effects", "3200.00", "12000.00", "", True),
    ("Экшн-камера GoPro Hero 12", "drones", "1800.00", "15000.00", "", True),
    ("Квадрокоптер DJI Mini 4 Pro", "drones", "5000.00", "45000.00", "", True),
    ("Неоновая вывеска «Love»", "neon-decor", "2200.00", "0.00", "", True),
    ("Световая арка LED", "neon-decor", "4500.00", "15000.00", "", True),
    ("Комплект Moving Head, 4 шт.", "light", "7000.00", "40000.00", "", True),
    ("Лазерный проектор для шоу", "light", "6000.00", "30000.00", "", True),
    ("Акустическая система JBL EON615, пара", "sound", "3500.00", "25000.00", "", True),
    ("Радиомикрофоны Shure, 2 шт.", "sound", "2400.00", "20000.00", "", True),
    ("Стробоскоп (снят с публикации)", "light", "800.00", "3000.00", "", False),
]
FIRST_OWNER_ITEMS = 9  # первые 9 позиций у первого владельца, остальные у второго


def get_or_create_user(db, email: str, name: str, role_name: str) -> User:
    user = db.scalar(select(User).where(User.email == email))
    if user:
        return user
    role = db.scalar(select(Role).where(Role.role_name == role_name))
    if role is None:
        raise SystemExit("В базе нет ролей. Сначала примените миграции: alembic upgrade head")
    user = User(
        email=email, password_hash=hash_password(DEMO_PASSWORD), name=name, role=role
    )
    db.add(user)
    db.flush()
    return user


def add_booking(db, equipment, renter, start_offset, days, deposit_status, trail):
    """Создаёт заявку сразу в нужном статусе и пишет её историю."""
    now = datetime.now(timezone.utc)
    start = date.today() + timedelta(days=start_offset)
    status = trail[-1]
    booking = Booking(
        equipment_id=equipment.id,
        renter_id=renter.id,
        start_date=start,
        end_date=start + timedelta(days=days - 1),
        days=days,
        price_per_day=equipment.price_per_day,
        total_price=equipment.price_per_day * days,
        deposit_amount=equipment.deposit,
        deposit_status=deposit_status,
        status=status,
        expires_at=now + timedelta(hours=24) if status == "sent" else None,
    )
    db.add(booking)
    db.flush()
    previous = None
    for step, to_status in enumerate(trail):
        actor = renter.id if to_status == "sent" else equipment.owner_id
        db.add(
            BookingStatusHistory(
                booking_id=booking.id,
                from_status=previous,
                to_status=to_status,
                changed_by=actor,
                # разные метки времени, чтобы история сортировалась верно
                created_at=now - timedelta(hours=len(trail) - step),
            )
        )
        previous = to_status


def main() -> None:
    with SessionLocal() as db:
        owner1, owner2, renter = (get_or_create_user(db, *u) for u in USERS)

        categories = {c.slug: c for c in db.scalars(select(Category))}
        items = []
        for index, (title, slug, price, deposit, description, active) in enumerate(EQUIPMENT):
            owner = owner1 if index < FIRST_OWNER_ITEMS else owner2
            item = db.scalar(
                select(Equipment).where(
                    Equipment.owner_id == owner.id, Equipment.title == title
                )
            )
            if item is None:
                if slug not in categories:
                    raise SystemExit(
                        f"Нет категории «{slug}». Примените миграцию 0002: alembic upgrade head"
                    )
                item = Equipment(
                    owner_id=owner.id,
                    category_id=categories[slug].id,
                    title=title,
                    description=description,
                    price_per_day=Decimal(price),
                    deposit=Decimal(deposit),
                    is_active=active,
                )
                db.add(item)
                db.flush()
            items.append(item)

        # Заявки создаём только в пустой таблице, чтобы не плодить дубли
        if db.scalar(select(func.count(Booking.id))) == 0:
            add_booking(db, items[0], renter, 2, 3, "none", ["sent"])
            add_booking(db, items[1], renter, 10, 2, "pending", ["sent", "confirmed"])
            add_booking(db, items[3], renter, -1, 3, "held", ["sent", "confirmed", "active"])
            add_booking(
                db, items[2], renter, -10, 2, "returned",
                ["sent", "confirmed", "active", "completed"],
            )
            print("Заявки: отправлена, подтверждена, в аренде, завершена")

        db.commit()

    print(f"Готово: {len(USERS)} пользователя, {len(EQUIPMENT)} единиц техники")
    print(f"Пароль у всех: {DEMO_PASSWORD}")
    for email, _, role in USERS:
        print(f"  {role:7} {email}")


if __name__ == "__main__":
    main()

from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.core.security import SESSION_COOKIE, create_access_token
from app.models.booking import Booking
from app.models.category import Category
from app.models.equipment import Equipment
from app.models.roles import Role
from app.models.user import User
from app.schemas.booking import BookingCreate
from app.services.auth_sessions import create_session
from app.services.booking_service import change_status, create_booking

pytestmark = pytest.mark.anyio


@dataclass(frozen=True)
class BookingCase:
    id: UUID
    users: dict[str, UUID]
    tokens: dict[str, str] = field(repr=False)

    @property
    def path(self) -> str:
        return f"/bookings/{self.id}"


@pytest.fixture
def booking_case(db_session_factory: sessionmaker[Session]) -> BookingCase:
    with db_session_factory() as db:
        roles = {role.role_name: role for role in db.scalars(select(Role))}
        users = {
            name: User(
                email=f"{uuid4().hex}@example.com",
                name=f"Тестовый пользователь {name}",
                password_hash="unused-in-booking-tests",
                role=roles[name],
            )
            for name in ("owner", "renter", "admin")
        }
        category = Category(name="Тестовая техника", slug=f"test-booking-{uuid4().hex}")
        equipment = Equipment(
            owner=users["owner"],
            category=category,
            title="Тестовое оборудование",
            price_per_day=Decimal("1000.00"),
            deposit=Decimal("500.00"),
        )
        db.add_all([*users.values(), equipment])
        db.flush()
        day = date.today() + timedelta(days=1)
        booking = create_booking(
            db,
            BookingCreate(equipment_id=equipment.id, start_date=day, end_date=day),
            users["renter"],
        )
        sessions = {name: create_session(db, user) for name, user in users.items()}
        db.flush()
        case = BookingCase(
            id=booking.id,
            users={name: user.id for name, user in users.items()},
            tokens={
                name: create_access_token(session.user_id, session.id, session.expires_at)
                for name, session in sessions.items()
            },
        )
        db.commit()
        return case


def sign_in_as(client: AsyncClient, booking_case: BookingCase, role: str) -> None:
    client.cookies.set(SESSION_COOKIE, booking_case.tokens[role])


@pytest.mark.parametrize("method", ["POST", "PATCH"])
@pytest.mark.parametrize(
    ("side", "new_role", "next_status"),
    [("renter", "owner", "confirmed"), ("owner", "renter", "cancelled")],
)
async def test_role_change_does_not_change_booking_side(
    client: AsyncClient,
    db_session_factory: sessionmaker[Session],
    booking_case: BookingCase,
    method: str,
    side: str,
    new_role: str,
    next_status: str,
):
    user_id = booking_case.users[side]
    sign_in_as(client, booking_case, side)
    original = await client.get(booking_case.path)
    assert original.status_code == 200
    before = original.json()
    assert before["status"] == "sent"
    assert [entry["to_status"] for entry in before["status_history"]] == ["sent"]

    with db_session_factory() as db:
        user = db.get(User, user_id)
        role = db.scalar(select(Role).where(Role.role_name == new_role))
        assert user is not None and role is not None
        user.role = role
        db.commit()

    profile = await client.get("/auth/me")
    assert profile.status_code == 200
    assert profile.json()["role"]["role_name"] == new_role
    denied = await client.request(
        method, f"{booking_case.path}/status", json={"to_status": next_status}
    )
    assert denied.status_code == 403

    after = await client.get(booking_case.path)
    assert after.status_code == 200
    assert after.json() == before


@pytest.mark.parametrize("method", ["POST", "PATCH"])
async def test_owner_renter_and_admin_keep_their_allowed_transitions(
    client: AsyncClient, booking_case: BookingCase, method: str
):
    status_path = f"{booking_case.path}/status"
    sign_in_as(client, booking_case, "admin")
    denied = await client.request(method, status_path, json={"to_status": "confirmed"})
    assert denied.status_code == 409

    steps = [
        ("owner", {"to_status": "confirmed"}, "pending"),
        ("owner", {"to_status": "active"}, "held"),
        ("renter", {"to_status": "dispute", "comment": "Вопрос по залогу"}, "held"),
        (
            "admin",
            {
                "to_status": "completed",
                "deposit_resolution": "returned",
                "comment": "Залог возвращён",
            },
            "returned",
        ),
    ]
    for role, payload, deposit_status in steps:
        user_id = booking_case.users[role]
        sign_in_as(client, booking_case, role)
        response = await client.request(method, status_path, json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == payload["to_status"]
        assert data["deposit_status"] == deposit_status
        entry = next(item for item in data["status_history"] if item["to_status"] == data["status"])
        assert entry["changed_by"] == str(user_id)
        assert entry["comment"] == payload.get("comment")
    assert len(data["status_history"]) == len(steps) + 1


@pytest.mark.parametrize(
    ("side", "reason"), [("renter", "cancelled_by_renter"), ("owner", "rejected_by_owner")]
)
async def test_booking_participant_can_cancel_on_their_own_side(
    client: AsyncClient, booking_case: BookingCase, side: str, reason: str
):
    sign_in_as(client, booking_case, side)
    response = await client.patch(
        f"{booking_case.path}/status", json={"to_status": "cancelled"}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "cancelled"
    assert data["cancel_reason"] == reason


def test_system_can_cancel_bookings_without_a_participant(
    db_session_factory: sessionmaker[Session], booking_case: BookingCase
):
    with db_session_factory() as db:
        booking = db.get(Booking, booking_case.id)
        assert booking is not None
        change_status(db, booking, "cancelled", actor_role="system", user_id=None)
        db.flush()
        assert booking.status == "cancelled"
        assert booking.cancel_reason == "expired"
        entry = next(item for item in booking.status_history if item.to_status == "cancelled")
        assert entry.changed_by is None

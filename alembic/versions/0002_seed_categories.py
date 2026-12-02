"""Seed equipment categories."""

import uuid

import sqlalchemy as sa

from alembic import op

revision = "0002_seed_categories"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None

categories = sa.table(
    "categories",
    sa.column("id", sa.Uuid()),
    sa.column("name", sa.String()),
    sa.column("slug", sa.String()),
)

CATEGORIES = [
    ("Спецэффекты", "effects"),
    ("Дроны и камеры", "drones"),
    ("Неоновые вывески и декор", "neon-decor"),
    ("Свет", "light"),
    ("Звук", "sound"),
]


def upgrade() -> None:
    op.bulk_insert(
        categories,
        [{"id": uuid.uuid4(), "name": name, "slug": slug} for name, slug in CATEGORIES],
    )


def downgrade() -> None:
    op.execute(
        categories.delete().where(categories.c.slug.in_([slug for _, slug in CATEGORIES]))
    )
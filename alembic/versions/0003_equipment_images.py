"""Add equipment images."""

import sqlalchemy as sa

from alembic import op

revision = "0003_equipment_images"
down_revision = "0002_seed_categories"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "equipment_images",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "equipment_id",
            sa.Uuid(),
            sa.ForeignKey("equipment.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("filename", sa.String(100), nullable=False),
        sa.Column("position", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index(
        "ix_equipment_images_equipment_id", "equipment_images", ["equipment_id"]
    )


def downgrade() -> None:
    op.drop_index("ix_equipment_images_equipment_id", table_name="equipment_images")
    op.drop_table("equipment_images")

"""Add the administrator role to the account roles."""

from alembic import op

revision = "0004_admin_role"
down_revision = "0003_equipment_images"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "INSERT INTO roles (role_name) VALUES ('admin') "
        "ON CONFLICT (role_name) DO NOTHING"
    )


def downgrade() -> None:
    # Preserve the role and any accounts created by the demo seed or the CLI.
    pass

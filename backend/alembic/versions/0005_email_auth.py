"""Store pending email verification and send limits."""

import sqlalchemy as sa

from alembic import op

revision = "0005_email_auth"
down_revision = "0004_admin_role"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "auth_challenges",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("purpose", sa.String(10), nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE")),
        sa.Column("name", sa.String(255)),
        sa.Column("password_hash", sa.String(255)),
        sa.Column("role_id", sa.Integer(), sa.ForeignKey("roles.role_id")),
        sa.Column("code_digest", sa.String(64), nullable=False),
        sa.Column("attempts_left", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("purpose IN ('register', 'login')", name="ck_auth_challenge_purpose"),
        sa.CheckConstraint("attempts_left >= 0", name="ck_auth_challenge_attempts"),
    )
    op.create_index("ix_auth_challenges_created_at", "auth_challenges", ["created_at"])
    op.create_table(
        "auth_send_limits",
        sa.Column("key", sa.String(320), primary_key=True),
        sa.Column("window_started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("auth_send_limits")
    op.drop_table("auth_challenges")

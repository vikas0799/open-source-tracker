"""Remove the teachers table. The app no longer has user accounts."""
from alembic import op
import sqlalchemy as sa

revision = "b7e3d19c5a42"
down_revision = "f82cd140ea30"
branch_labels = None
depends_on = None


def upgrade():
    if sa.inspect(op.get_bind()).has_table("teachers"):
        op.drop_table("teachers")


def downgrade():
    # Restores the empty table. Deleted accounts cannot be recovered.
    op.create_table(
        "teachers",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("hashed_password", sa.String(255), nullable=False),
        sa.Column("full_name", sa.String(255), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_teachers_email", "teachers", ["email"], unique=True)
    op.create_index("ix_teachers_id", "teachers", ["id"])

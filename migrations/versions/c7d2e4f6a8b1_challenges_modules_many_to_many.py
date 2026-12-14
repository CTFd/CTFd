"""Allow challenges to belong to many modules

Revision ID: c7d2e4f6a8b1
Revises: a3e1c5d7b9f2
Create Date: 2026-11-26 12:00:00.000000

"""

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "c7d2e4f6a8b1"
down_revision = "a3e1c5d7b9f2"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    rows = bind.execute(
        sa.text("SELECT id, module_id FROM challenges WHERE module_id IS NOT NULL")
    ).fetchall()

    module_challenges = op.create_table(
        "module_challenges",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("module_id", sa.Integer(), nullable=False),
        sa.Column("challenge_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["challenge_id"], ["challenges.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["module_id"], ["modules.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("module_id", "challenge_id", name="uq_module_challenge"),
    )

    op.bulk_insert(
        module_challenges,
        [{"module_id": r.module_id, "challenge_id": r.id} for r in rows],
    )

    url = str(bind.engine.url)
    if url.startswith("mysql"):
        op.drop_constraint("challenges_ibfk_2", "challenges", type_="foreignkey")
    op.drop_column("challenges", "module_id")


def downgrade():
    op.add_column("challenges", sa.Column("module_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        None, "challenges", "modules", ["module_id"], ["id"], ondelete="SET NULL"
    )
    # Challenges in multiple modules will only keep their first module id
    op.execute(
        "UPDATE challenges SET module_id = ("
        "SELECT MIN(module_challenges.module_id) FROM module_challenges "
        "WHERE module_challenges.challenge_id = challenges.id)"
    )
    op.drop_table("module_challenges")

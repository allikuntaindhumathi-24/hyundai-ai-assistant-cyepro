"""Add document_pages table, pdf_metadata column, and nullable global document owner.

Revision ID: 0002_doc_pages_meta
Revises: 0001_initial_schema
Create Date: 2026-12-06
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_doc_pages_meta"
down_revision: Union[str, Sequence[str], None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Allow system-seeded global brochures (user_id NULL) and store extracted page text."""
    op.alter_column("documents", "user_id", existing_type=sa.Uuid(), nullable=True)
    op.add_column("documents", sa.Column("pdf_metadata", sa.JSON(), nullable=True))
    op.create_check_constraint(
        op.f("ck_documents_private_document_requires_owner"),
        "documents",
        "(visibility != 'private') OR (user_id IS NOT NULL)",
    )

    op.create_table(
        "document_pages",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("document_id", sa.Uuid(), nullable=False),
        sa.Column("page_number", sa.Integer(), nullable=False),
        sa.Column("text_content", sa.Text(), nullable=False),
        sa.Column("char_count", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("page_number >= 1", name=op.f("ck_document_pages_positive_page_number")),
        sa.ForeignKeyConstraint(
            ["document_id"],
            ["documents.id"],
            name=op.f("fk_document_pages_document_id_documents"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_document_pages")),
        sa.UniqueConstraint(
            "document_id",
            "page_number",
            name=op.f("uq_document_pages_doc_page_unique"),
        ),
    )
    op.create_index(
        op.f("ix_document_pages_document_id"),
        "document_pages",
        ["document_id"],
        unique=False,
    )


def downgrade() -> None:
    """Revert document_pages table and documents alterations."""
    op.drop_index(op.f("ix_document_pages_document_id"), table_name="document_pages")
    op.drop_table("document_pages")

    op.drop_constraint(
        op.f("ck_documents_private_document_requires_owner"),
        "documents",
        type_="check",
    )
    op.drop_column("documents", "pdf_metadata")
    op.alter_column("documents", "user_id", existing_type=sa.Uuid(), nullable=False)

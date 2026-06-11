"""Small SQLite compatibility migration for demo databases.

SQLAlchemy create_all creates new tables, but it does not add columns to an
existing SQLite database. This helper keeps older student/demo DB files working
after the project gained ecommerce, profile, RAG, and attachment features.
"""
from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.engine import Engine


def _columns(conn, table: str) -> set[str]:
    try:
        rows = conn.execute(text(f"PRAGMA table_info({table})")).fetchall()
        return {row[1] for row in rows}
    except Exception:
        return set()


def _add_column(conn, table: str, name: str, ddl: str) -> None:
    existing = _columns(conn, table)
    if not existing or name in existing:
        return
    try:
        conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))
    except Exception as exc:
        print(f"[DB compat] Could not add {table}.{name}: {exc}")


def ensure_sqlite_compat(engine: Engine) -> None:
    if engine.dialect.name != "sqlite":
        return
    with engine.begin() as conn:
        for name, ddl in {
            "phone": "VARCHAR(30)",
            "address": "VARCHAR(500)",
            "city": "VARCHAR(120)",
            "state": "VARCHAR(120)",
            "pincode": "VARCHAR(20)",
            "preferred_contact": "VARCHAR(50) DEFAULT 'email'",
            "refund_preference": "VARCHAR(80) DEFAULT 'original_payment'",
            "avatar_url": "VARCHAR(500)",
            "updated_at": "DATETIME",
        }.items():
            _add_column(conn, "users", name, ddl)

        for name, ddl in {
            "sentiment_score": "FLOAT",
            "urgency_score": "INTEGER",
            "detected_language": "VARCHAR DEFAULT 'en'",
            "summary": "TEXT",
            "category": "VARCHAR",
            "channel_message_id": "VARCHAR",
            "channel_metadata": "JSON",
            "sla_deadline": "DATETIME",
            "sla_breached": "BOOLEAN DEFAULT 0",
            "csat_score": "INTEGER",
            "csat_comment": "TEXT",
            "resolved_at": "DATETIME",
            "first_response_at": "DATETIME",
        }.items():
            _add_column(conn, "tickets", name, ddl)

        for name, ddl in {
            "language": "VARCHAR DEFAULT 'en'",
            "sentiment_score": "FLOAT",
            "feedback": "INTEGER",
            "sources": "JSON",
            "attachment_url": "VARCHAR",
            "attachment_type": "VARCHAR",
        }.items():
            _add_column(conn, "messages", name, ddl)

        for name, ddl in {
            "brand": "VARCHAR(120) DEFAULT 'NovaTech'",
            "image_url": "VARCHAR(500)",
            "rating": "FLOAT DEFAULT 4.5",
            "specs": "TEXT",
        }.items():
            _add_column(conn, "product", name, ddl)

        for name, ddl in {
            "payment_status": "VARCHAR(30) DEFAULT 'paid'",
            "payment_method": "VARCHAR(50) DEFAULT 'demo_upi'",
            "order_date": "DATETIME",
            "estimated_delivery": "DATETIME",
        }.items():
            _add_column(conn, "orders", name, ddl)

        for name, ddl in {
            "product": "VARCHAR DEFAULT 'general'",
            "topic": "VARCHAR DEFAULT 'support'",
            "language": "VARCHAR DEFAULT 'en'",
            "source": "VARCHAR DEFAULT 'manual'",
            "source_ticket_id": "INTEGER",
            "status": "VARCHAR DEFAULT 'draft'",
            "approved_by": "INTEGER",
            "added_to_chroma": "BOOLEAN DEFAULT 0",
            "updated_at": "DATETIME",
        }.items():
            _add_column(conn, "knowledge_entries", name, ddl)

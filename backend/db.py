from contextlib import contextmanager
from decimal import Decimal
from datetime import date, datetime, time
from typing import Any, Optional
import pymysql
from pymysql.cursors import DictCursor
from .config import DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME


def get_connection(autocommit: bool = False):
    """Create a new PyMySQL connection to XAMPP MariaDB."""
    return pymysql.connect(
        host=DB_HOST,
        port=DB_PORT,
        user=DB_USER,
        password=DB_PASSWORD,
        database=DB_NAME,
        charset="utf8mb4",
        cursorclass=DictCursor,
        autocommit=autocommit,
        connect_timeout=5,
    )


@contextmanager
def db_cursor(commit: bool = False):
    """Context manager yielding a parameterized DictCursor with safe rollback."""
    conn = get_connection(autocommit=False)
    try:
        with conn.cursor() as cursor:
            yield cursor
        if commit:
            conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def serialize_row(row: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    """Convert Decimal/date/datetime values in a DB row into JSON-safe types."""
    if row is None:
        return None
    out: dict[str, Any] = {}
    for k, v in row.items():
        if isinstance(v, Decimal):
            out[k] = float(v)
        elif isinstance(v, datetime):
            out[k] = v.strftime("%Y-%m-%d %H:%M:%S")
        elif isinstance(v, date):
            out[k] = v.isoformat()
        elif isinstance(v, time):
            out[k] = v.strftime("%H:%M:%S")
        else:
            out[k] = v
    return out


def serialize_rows(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [serialize_row(r) for r in rows if r is not None]


def fetch_all(sql: str, params: tuple | list = ()) -> list[dict[str, Any]]:
    with db_cursor(commit=False) as cur:
        cur.execute(sql, params)
        return serialize_rows(cur.fetchall())


def fetch_one(sql: str, params: tuple | list = ()) -> Optional[dict[str, Any]]:
    with db_cursor(commit=False) as cur:
        cur.execute(sql, params)
        return serialize_row(cur.fetchone())


def execute(sql: str, params: tuple | list = ()) -> int:
    with db_cursor(commit=True) as cur:
        cur.execute(sql, params)
        return cur.lastrowid or cur.rowcount

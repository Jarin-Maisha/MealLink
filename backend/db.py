from contextlib import contextmanager
from decimal import Decimal
from datetime import date, datetime, time
from pathlib import Path
from typing import Any, Optional
import certifi
import pymysql
from pymysql.cursors import DictCursor
from .config import (
    DB_CONNECT_TIMEOUT,
    DB_HOST,
    DB_NAME,
    DB_PASSWORD,
    DB_PORT,
    DB_SSL,
    DB_SSL_CA,
    DB_USER,
)


def _build_ssl_config() -> Optional[dict[str, str]]:
    if not DB_SSL:
        return None
    if DB_SSL_CA and Path(DB_SSL_CA).is_file():
        return {"ca": DB_SSL_CA}
    return {"ca": certifi.where()}


def get_connection(autocommit: bool = False):
    """Create a new PyMySQL connection to local MariaDB or cloud MySQL/TiDB."""
    kwargs: dict[str, Any] = {
        "host": DB_HOST,
        "port": DB_PORT,
        "user": DB_USER,
        "password": DB_PASSWORD,
        "database": DB_NAME,
        "charset": "utf8mb4",
        "cursorclass": DictCursor,
        "autocommit": autocommit,
        "connect_timeout": DB_CONNECT_TIMEOUT,
    }
    ssl_cfg = _build_ssl_config()
    if ssl_cfg is not None:
        kwargs["ssl"] = ssl_cfg
    return pymysql.connect(**kwargs)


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

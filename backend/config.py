import os
from pathlib import Path
from urllib.parse import unquote, urlparse
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _parse_bool(value: str, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in ("1", "true", "yes", "on", "require", "required")


DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
_parsed_db_url = urlparse(DATABASE_URL) if DATABASE_URL else None

if _parsed_db_url and _parsed_db_url.scheme.startswith("mysql"):
    DB_HOST = _parsed_db_url.hostname or "127.0.0.1"
    DB_PORT = int(_parsed_db_url.port or 3306)
    DB_USER = unquote(_parsed_db_url.username or "root")
    DB_PASSWORD = unquote(_parsed_db_url.password or "")
    DB_NAME = _parsed_db_url.path.lstrip("/") or "meallink_db"
else:
    DB_HOST = os.getenv("DB_HOST", "127.0.0.1")
    DB_PORT = int(os.getenv("DB_PORT", "3306"))
    DB_USER = os.getenv("DB_USER", "root")
    DB_PASSWORD = os.getenv("DB_PASSWORD", "")
    DB_NAME = os.getenv("DB_NAME", "meallink_db")

DB_SSL = _parse_bool(os.getenv("DB_SSL", "false"), default=False)
DB_SSL_CA = os.getenv("DB_SSL_CA", "").strip()
DB_CONNECT_TIMEOUT = int(os.getenv("DB_CONNECT_TIMEOUT", "10"))

SESSION_TTL_HOURS = int(os.getenv("SESSION_TTL_HOURS", "24"))
APP_ENV = os.getenv("APP_ENV", "development").strip().lower()
ENABLE_DOCS = _parse_bool(
    os.getenv("ENABLE_DOCS"),
    default=(APP_ENV != "production"),
)
APP_HOST = os.getenv("APP_HOST", "0.0.0.0")
APP_PORT = int(os.getenv("PORT") or os.getenv("APP_PORT", "8000"))

_raw_cors = os.getenv("CORS_ORIGINS", "*").strip()
CORS_ORIGINS = [o.strip() for o in _raw_cors.split(",") if o.strip()] or ["*"]

FRONTEND_DIR = BASE_DIR / "frontend"

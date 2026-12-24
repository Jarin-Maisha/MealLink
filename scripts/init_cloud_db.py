"""Initialize a cloud MySQL/MariaDB/TiDB database using existing schema.sql & seed.sql.

Does NOT modify database/schema.sql or database/seed.sql on disk.
Instead, it reads them and strips only the hardcoded `CREATE DATABASE ... meallink_db;`
and `USE meallink_db;` lines in memory so they import cleanly into whatever database name
your cloud provider assigns (e.g., `defaultdb`, `test`, or `meallink_db`).

Usage (reads DB_* or DATABASE_URL from env or .env):
    python scripts/init_cloud_db.py              # Safe: aborts if target DB already has tables
    python scripts/init_cloud_db.py --schema-only
    python scripts/init_cloud_db.py --force      # WARNING: drops and recreates existing tables
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from backend.config import DB_HOST, DB_NAME, DB_PORT, DB_SSL  # noqa: E402
from backend.db import get_connection  # noqa: E402

SCHEMA_FILE = BASE_DIR / "database" / "schema.sql"
SEED_FILE = BASE_DIR / "database" / "seed.sql"


def split_sql_statements(sql_text: str) -> list[str]:
    """Strip SQL `-- ` comments outside strings and split into statements safely."""
    # Remove hardcoded CREATE DATABASE ... meallink_db; and USE meallink_db;
    text = re.sub(
        r"(?is)CREATE\s+DATABASE\s+IF\s+NOT\s+EXISTS\s+`?meallink_db`?[^;]*;",
        "",
        sql_text,
    )
    text = re.sub(r"(?im)^\s*USE\s+`?meallink_db`?\s*;\s*$", "", text)

    statements: list[str] = []
    buf: list[str] = []
    in_single = False
    in_double = False
    escape = False
    in_line_comment = False
    i = 0
    n = len(text)

    while i < n:
        ch = text[i]
        if in_line_comment:
            if ch == "\n":
                in_line_comment = False
                buf.append(ch)
            i += 1
            continue
        if escape:
            buf.append(ch)
            escape = False
            i += 1
            continue
        if ch == "\\" and (in_single or in_double):
            buf.append(ch)
            escape = True
            i += 1
            continue
        if not in_single and not in_double and ch == "-" and i + 1 < n and text[i + 1] == "-":
            next_ch = text[i + 2] if i + 2 < n else "\n"
            if next_ch in (" ", "\t", "\r", "\n", "-"):
                in_line_comment = True
                i += 2
                continue
        if ch == "'" and not in_double:
            in_single = not in_single
            buf.append(ch)
            i += 1
            continue
        if ch == '"' and not in_single:
            in_double = not in_double
            buf.append(ch)
            i += 1
            continue
        if ch == ";" and not in_single and not in_double:
            stmt = "".join(buf).strip()
            if stmt:
                statements.append(stmt)
            buf = []
            i += 1
            continue
        buf.append(ch)
        i += 1

    trailing = "".join(buf).strip()
    if trailing:
        statements.append(trailing)
    return statements


def run_sql_file(cursor, path: Path) -> int:
    sql_text = path.read_text(encoding="utf-8")
    statements = split_sql_statements(sql_text)
    for idx, stmt in enumerate(statements, start=1):
        try:
            cursor.execute(stmt)
        except Exception as exc:
            preview = " ".join(stmt.split())[:140]
            raise RuntimeError(
                f"Failed in {path.name} statement #{idx}: {preview}\nError: {exc}"
            ) from exc
    return len(statements)


def main() -> int:
    parser = argparse.ArgumentParser(description="Initialize MealLink cloud database.")
    parser.add_argument(
        "--schema-only",
        action="store_true",
        help="Import database/schema.sql without database/seed.sql.",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Proceed even if the target database already has tables (DESTRUCTIVE: schema.sql drops tables).",
    )
    args = parser.parse_args()

    print(f"Connecting to {DB_HOST}:{DB_PORT}/{DB_NAME} (SSL={'on' if DB_SSL else 'off'})...")
    conn = get_connection(autocommit=True)
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT COUNT(*) AS cnt FROM information_schema.tables WHERE table_schema = DATABASE()"
            )
            existing = cur.fetchone()["cnt"]
            if existing > 0 and not args.force:
                print(
                    f"ABORTED: Database '{DB_NAME}' already contains {existing} tables/views.\n"
                    "Re-run with --force only if you intend to drop and recreate them."
                )
                return 1

            print(f"Importing {SCHEMA_FILE.name}...")
            count_schema = run_sql_file(cur, SCHEMA_FILE)
            print(f"  Executed {count_schema} statements.")

            if not args.schema_only:
                print(f"Importing {SEED_FILE.name}...")
                count_seed = run_sql_file(cur, SEED_FILE)
                print(f"  Executed {count_seed} statements.")

            cur.execute(
                "SELECT table_type, COUNT(*) AS cnt "
                "FROM information_schema.tables WHERE table_schema = DATABASE() "
                "GROUP BY table_type ORDER BY table_type"
            )
            summary = {row["table_type"]: row["cnt"] for row in cur.fetchall()}
            print("Database initialization complete!")
            for ttype, cnt in summary.items():
                print(f"  {ttype}: {cnt}")
    finally:
        conn.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""MealLink Hybrid Launcher (Localhost + LAN + optional Cloudflare HTTPS Tunnel).

- Verifies XAMPP MariaDB/MySQL is running on DB_HOST:DB_PORT (never exposes port 3306).
- Dynamically detects active LAN IPv4 address (handles switching Wi-Fi networks).
- Starts FastAPI (serving frontend + API) bound to 0.0.0.0:<APP_PORT> in production mode
  (no --reload, /docs disabled unless ENABLE_DOCS=true).
- When internet is available and `cloudflared` is installed (unless --no-tunnel is passed),
  starts a Cloudflare HTTPS Tunnel (Named Tunnel if configured, otherwise free Quick Tunnel).
- Tracks child PIDs in .meallink_runtime.json so `stop_meallink.bat` stops cleanly.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path
from typing import Optional

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from backend.config import APP_PORT, DB_HOST, DB_NAME, DB_PORT  # noqa: E402
from backend.db import fetch_one  # noqa: E402

RUNTIME_FILE = BASE_DIR / ".meallink_runtime.json"
LOG_DIR = BASE_DIR / "logs"
QUICK_TUNNEL_RE = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com", re.IGNORECASE)


def check_tcp(host: str, port: int, timeout: float = 2.0) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def detect_lan_ips() -> list[str]:
    """Detect active private LAN IPv4 addresses dynamically (works offline too)."""
    ips: list[str] = []
    # Method 1: UDP route trick (works without sending packets when a LAN gateway exists)
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.settimeout(0.5)
            s.connect(("10.255.255.255", 1))
            primary = s.getsockname()[0]
            if primary and not primary.startswith(("127.", "169.254.")):
                ips.append(primary)
    except OSError:
        pass

    # Method 2: Hostname address enumeration fallback
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            addr = info[4][0]
            if addr and not addr.startswith(("127.", "169.254.")) and addr not in ips:
                ips.append(addr)
    except OSError:
        pass
    return ips


def check_internet(timeout: float = 3.0) -> bool:
    """Quick connectivity check without blocking offline startup."""
    return check_tcp("1.1.1.1", 443, timeout=timeout) or check_tcp("8.8.8.8", 443, timeout=timeout)


def find_cloudflared() -> Optional[str]:
    found = shutil.which("cloudflared")
    if found:
        return found
    candidates = [
        Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "cloudflared" / "cloudflared.exe",
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "cloudflared" / "cloudflared.exe",
        Path.home() / "AppData" / "Local" / "Microsoft" / "WinGet" / "Links" / "cloudflared.exe",
    ]
    for path in candidates:
        if path.is_file():
            return str(path)
    return None


def wait_for_http_live(port: int, timeout_s: float = 20.0) -> bool:
    deadline = time.time() + timeout_s
    url = f"http://127.0.0.1:{port}/api/live"
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2.0) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.4)
    return False


def check_database() -> tuple[bool, str]:
    if not check_tcp(DB_HOST, DB_PORT, timeout=2.5):
        return (
            False,
            f"Cannot reach MySQL/MariaDB at {DB_HOST}:{DB_PORT}.\n"
            "  -> Open XAMPP Control Panel and click 'Start' next to MySQL, then re-run start_meallink.bat.",
        )
    try:
        row = fetch_one(
            "SELECT COUNT(*) AS cnt, DATABASE() AS db_name "
            "FROM information_schema.tables WHERE table_schema = DATABASE()"
        )
        cnt = row["cnt"] if row else 0
        dbname = row["db_name"] if row else DB_NAME
        if cnt == 0:
            return (
                False,
                f"Connected to {DB_HOST}:{DB_PORT}, but database '{dbname}' has 0 tables.\n"
                "  -> Import database/schema.sql and database/seed.sql in phpMyAdmin (no data was modified).",
            )
        return True, f"Connected to {dbname} on {DB_HOST}:{DB_PORT} ({cnt} tables/views, PRIVATE)"
    except Exception as exc:
        return (
            False,
            f"MySQL port {DB_PORT} is open, but query failed ({type(exc).__name__}).\n"
            "  -> Check DB_USER, DB_PASSWORD, and DB_NAME in your local .env file.",
        )


def save_runtime(data: dict) -> None:
    RUNTIME_FILE.write_text(json.dumps(data, indent=2), encoding="utf-8")


def clear_runtime() -> None:
    try:
        if RUNTIME_FILE.exists():
            RUNTIME_FILE.unlink()
    except OSError:
        pass


def stop_process(proc: Optional[subprocess.Popen]) -> None:
    if not proc or proc.poll() is not None:
        return
    try:
        proc.terminate()
        proc.wait(timeout=5)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass


def main() -> int:
    parser = argparse.ArgumentParser(description="Start MealLink in Hybrid Local + Public mode.")
    parser.add_argument("--no-tunnel", action="store_true", help="Run localhost + LAN only (skip Cloudflare Tunnel).")
    parser.add_argument("--port", type=int, default=APP_PORT, help="Port to bind FastAPI on (default: 8000).")
    parser.add_argument("--enable-docs", action="store_true", help="Keep /docs enabled (off by default in hybrid public mode).")
    args = parser.parse_args()

    LOG_DIR.mkdir(exist_ok=True)
    port = args.port

    print("=" * 68)
    print("  MealLink Hybrid Server — Localhost + LAN + Public HTTPS Tunnel")
    print("=" * 68)

    # 1. Verify XAMPP MySQL/MariaDB is running (read-only check; never modifies DB)
    print("\n[1/4] Checking XAMPP MySQL / MariaDB...")
    db_ok, db_msg = check_database()
    if not db_ok:
        print(f"[ERROR] {db_msg}")
        return 1
    print(f"  [OK] {db_msg}")

    # 2. Check port availability
    if check_tcp("127.0.0.1", port, timeout=1.0):
        print(f"\n[ERROR] Port {port} is already in use.")
        print("  -> Run stop_meallink.bat first if MealLink is already running.")
        return 1

    # 3. Detect LAN IPv4 addresses dynamically
    lan_ips = detect_lan_ips()

    # 4. Start FastAPI (serves frontend + API) bound to 0.0.0.0, NO --reload
    print(f"\n[2/4] Starting MealLink backend + frontend on 0.0.0.0:{port}...")
    env = os.environ.copy()
    env.setdefault("APP_ENV", "production")
    env["ENABLE_DOCS"] = "true" if args.enable_docs else "false"
    env["APP_HOST"] = "0.0.0.0"
    env["APP_PORT"] = str(port)
    env["PORT"] = str(port)

    server_log = open(LOG_DIR / "meallink_server.log", "a", encoding="utf-8")
    uvicorn_cmd = [
        sys.executable,
        "-m",
        "uvicorn",
        "backend.main:app",
        "--host",
        "0.0.0.0",
        "--port",
        str(port),
        "--proxy-headers",
        "--forwarded-allow-ips",
        "*",
    ]
    uvicorn_proc = subprocess.Popen(
        uvicorn_cmd,
        cwd=str(BASE_DIR),
        env=env,
        stdout=server_log,
        stderr=subprocess.STDOUT,
    )

    if not wait_for_http_live(port, timeout_s=20.0):
        print(f"[ERROR] FastAPI failed to start on port {port}. Check logs/meallink_server.log.")
        stop_process(uvicorn_proc)
        server_log.close()
        return 1
    print("  [OK] FastAPI backend & frontend are live (Swagger docs disabled in public mode).")

    # 5. Start Cloudflare Tunnel when online & available
    print("\n[3/4] Checking public HTTPS tunnel...")
    tunnel_proc: Optional[subprocess.Popen] = None
    tunnel_log_file = None
    public_url: Optional[str] = None
    tunnel_status = "Disabled (--no-tunnel)"

    if not args.no_tunnel:
        cf_bin = find_cloudflared()
        if not cf_bin:
            tunnel_status = "cloudflared not installed (run: winget install --id Cloudflare.cloudflared)"
            print(f"  [WARN] {tunnel_status}")
        elif not check_internet():
            tunnel_status = "OFFLINE — no internet detected (public URL unavailable; localhost & LAN active)"
            print(f"  [OFFLINE] {tunnel_status}")
        else:
            tunnel_token = os.getenv("CLOUDFLARE_TUNNEL_TOKEN", "").strip()
            tunnel_name = os.getenv("CLOUDFLARE_TUNNEL_NAME", "").strip()
            configured_url = os.getenv("CLOUDFLARE_PUBLIC_URL", "").strip()

            tunnel_log_path = LOG_DIR / "cloudflared.log"
            tunnel_log_file = open(tunnel_log_path, "w", encoding="utf-8")

            if tunnel_token:
                cf_cmd = [cf_bin, "tunnel", "--no-autoupdate", "run", "--token", tunnel_token]
                tunnel_status = "Permanent Named Tunnel (token)"
                public_url = configured_url or "(check Cloudflare Zero Trust dashboard for hostname)"
            elif tunnel_name:
                cf_cmd = [cf_bin, "tunnel", "--no-autoupdate", "run", tunnel_name]
                tunnel_status = f"Permanent Named Tunnel ({tunnel_name})"
                public_url = configured_url or "(check ~/.cloudflared/config.yml for hostname)"
            else:
                cf_cmd = [cf_bin, "tunnel", "--no-autoupdate", "--url", f"http://127.0.0.1:{port}"]
                tunnel_status = "Temporary Quick Tunnel (trycloudflare.com — changes on restart)"

            found_event = threading.Event()
            url_holder: list[str] = []

            def _pump_tunnel_output(pipe, log_fh):
                for raw_line in iter(pipe.readline, ""):
                    log_fh.write(raw_line)
                    log_fh.flush()
                    if not public_url and not url_holder:
                        match = QUICK_TUNNEL_RE.search(raw_line)
                        if match:
                            url_holder.append(match.group(0))
                            found_event.set()

            tunnel_proc = subprocess.Popen(
                cf_cmd,
                cwd=str(BASE_DIR),
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
            threading.Thread(
                target=_pump_tunnel_output,
                args=(tunnel_proc.stdout, tunnel_log_file),
                daemon=True,
            ).start()

            if not public_url:
                if found_event.wait(timeout=20.0) and url_holder:
                    public_url = url_holder[0]
                    print(f"  [OK] Public HTTPS tunnel ready: {public_url}")
                else:
                    tunnel_status = "Starting or failed (check logs/cloudflared.log)"
                    print(f"  [WARN] Could not capture tunnel URL within 20s. Check logs/cloudflared.log.")
            else:
                time.sleep(2.0)
                print(f"  [OK] {tunnel_status}: {public_url}")

    save_runtime(
        {
            "uvicorn_pid": uvicorn_proc.pid,
            "cloudflared_pid": tunnel_proc.pid if tunnel_proc else None,
            "port": port,
            "lan_ips": lan_ips,
            "public_url": public_url,
            "started_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        }
    )

    # 6. Print URL Dashboard
    print("\n[4/4] MealLink is running!")
    print("-" * 68)
    print(f"  Localhost (this laptop):  http://127.0.0.1:{port}")
    if lan_ips:
        for ip in lan_ips:
            print(f"  LAN / Same Wi-Fi:         http://{ip}:{port}")
    else:
        print("  LAN / Same Wi-Fi:         (No active LAN IPv4 detected)")
    if public_url:
        print(f"  Public HTTPS (worldwide): {public_url}")
    else:
        print(f"  Public HTTPS (worldwide): Unavailable — {tunnel_status}")
    print(f"  MySQL Database:           PRIVATE at {DB_HOST}:{DB_PORT} (never exposed)")
    print(f"  Logs:                     {LOG_DIR}")
    print("-" * 68)
    print("  Press Ctrl+C in this window or run stop_meallink.bat to stop.")
    print("  (Stopping MealLink leaves your XAMPP MySQL database running safely.)\n")

    shutdown_flag = threading.Event()

    def _handle_sig(_signum, _frame):
        shutdown_flag.set()

    signal.signal(signal.SIGINT, _handle_sig)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, _handle_sig)

    try:
        while not shutdown_flag.is_set():
            if uvicorn_proc.poll() is not None:
                print("\n[ERROR] FastAPI server exited unexpectedly. Check logs/meallink_server.log.")
                break
            time.sleep(0.5)
    finally:
        print("\nShutting down MealLink (leaving XAMPP MySQL untouched)...")
        stop_process(tunnel_proc)
        stop_process(uvicorn_proc)
        if tunnel_log_file:
            tunnel_log_file.close()
        server_log.close()
        clear_runtime()
        print("MealLink stopped cleanly.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

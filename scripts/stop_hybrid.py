"""Gracefully stop MealLink's FastAPI server and Cloudflare Tunnel (leaves XAMPP MySQL untouched)."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
RUNTIME_FILE = BASE_DIR / ".meallink_runtime.json"


def kill_pid(pid: int, label: str) -> None:
    if not pid:
        return
    if os.name == "nt":
        res = subprocess.run(
            ["taskkill", "/PID", str(pid), "/T", "/F"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if res.returncode == 0:
            print(f"  [OK] Stopped {label} (PID {pid})")
        else:
            print(f"  [INFO] {label} (PID {pid}) was already stopped.")
    else:
        try:
            os.kill(pid, 15)
            print(f"  [OK] Stopped {label} (PID {pid})")
        except OSError:
            print(f"  [INFO] {label} (PID {pid}) was already stopped.")


def main() -> int:
    print("Stopping MealLink hybrid services (XAMPP MySQL will stay running)...")
    if not RUNTIME_FILE.exists():
        print("  [INFO] No active runtime file (.meallink_runtime.json) found.")
        return 0

    try:
        data = json.loads(RUNTIME_FILE.read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"  [WARN] Could not read runtime file: {exc}")
        return 1

    if data.get("cloudflared_pid"):
        kill_pid(int(data["cloudflared_pid"]), "Cloudflare Tunnel")
    if data.get("uvicorn_pid"):
        kill_pid(int(data["uvicorn_pid"]), "FastAPI server")

    try:
        RUNTIME_FILE.unlink()
    except OSError:
        pass
    print("Done. Your XAMPP MySQL database was not modified or stopped.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

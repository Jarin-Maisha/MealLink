# MealLink Hybrid Local + Public Hosting Guide

Run **MealLink** directly on your laptop using your existing **XAMPP MariaDB/MySQL** database (`127.0.0.1:3306`), accessible on:
1. **Localhost** (`http://127.0.0.1:8000`) — works offline and online.
2. **LAN / Wi-Fi** (`http://<your-laptop-ip>:8000`) — works offline and online for devices on the same Wi-Fi network.
3. **Public HTTPS** (`https://...`) — works worldwide via **Cloudflare Tunnel** whenever your laptop and internet connection are online.

Your **Fly.io deployment** (`Dockerfile`, `fly.toml`, `.dockerignore`, and `meallink-app`) is completely preserved and untouched.

---

## Architecture & Security Model

- **FastAPI serves BOTH the frontend and `/api/*`** from a single port (`0.0.0.0:8000`), so CORS stays simple and relative paths work identically on localhost, LAN, and public HTTPS.
- **XAMPP MySQL stays 100% private** on `127.0.0.1:3306`. Neither Windows Firewall nor Cloudflare Tunnel exposes port `3306`.
- **Production defaults in `start_meallink.bat`:**
  - Runs `uvicorn` **without** `--reload`.
  - Sets `APP_ENV=production` and `ENABLE_DOCS=false` so `/docs`, `/redoc`, and `/openapi.json` are disabled publicly.
  - Sends security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`).
  - No router port forwarding required.
- **Offline-ready frontend:** All HTML, CSS, JS, and food images are served locally. Google Fonts only load non-blocking when `navigator.onLine` is true; offline/LAN falls back instantaneously to system fonts.

---

## One-Time Setup

### 1. Copy `.env.example` to `.env` (if you don't already have `.env`)
```powershell
Copy-Item .env.example .env
```
Default local XAMPP values work out of the box (`DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_USER=root`, `DB_PASSWORD=`, `DB_NAME=meallink_db`, `DB_SSL=false`).

### 2. Allow LAN access on Windows Firewall (TCP 8000, Private Wi-Fi only)
Open PowerShell **as Administrator** and run:
```powershell
.\setup_firewall.ps1
```
*(To remove it later: `.\setup_firewall.ps1 -Remove`. Port `3306` is never opened.)*

### 3. Install Cloudflare Tunnel (`cloudflared`) — Free
```powershell
winget install --id Cloudflare.cloudflared
```
Close and reopen PowerShell (or `start_meallink.bat` also checks standard install locations automatically).

---

## Daily Usage

### Start MealLink (Hybrid Mode)
1. Open **XAMPP Control Panel** and start **MySQL** (and Apache only if you want phpMyAdmin).
2. Double-click **`start_meallink.bat`** (or run `.\start_meallink.bat`).

The script automatically:
- Checks XAMPP MySQL connectivity & verifies `meallink_db` has tables (read-only check; never modifies data).
- Detects your current Wi-Fi/LAN IPv4 address dynamically (even after switching networks!).
- Starts FastAPI on `0.0.0.0:8000` (serves frontend + API).
- Starts Cloudflare HTTPS Tunnel if internet is available (or switches gracefully to `[OFFLINE]` mode if disconnected).
- Prints your **Localhost**, **LAN / Wi-Fi**, and **Public HTTPS** URLs.

To run **local + LAN only** without a public tunnel:
```powershell
.\start_meallink.bat --no-tunnel
```

### Stop MealLink
Press **`Ctrl+C`** in the MealLink window, **or** double-click **`stop_meallink.bat`**.
Your XAMPP MySQL database remains running and untouched.

---

## Temporary vs. Permanent Public URLs (Cloudflare Tunnel)

| Tunnel Type | Account / Domain Needed? | URL Stability | Cost |
| --- | --- | --- | --- |
| **Quick Tunnel (default)** | **None** | Temporary `https://<random>.trycloudflare.com` (changes on each restart) | Free |
| **Named Tunnel (permanent)** | Free Cloudflare account + your own domain on Cloudflare | **Permanent** custom hostname (e.g., `https://meals.yourdomain.com`) | Free (domain registration cost if you don't own one) |

### Upgrading to a Permanent Hostname (Optional)
1. Create a free Cloudflare account and add a domain you own.
2. Authenticate and create a tunnel:
   ```powershell
   cloudflared tunnel login
   cloudflared tunnel create meallink
   cloudflared tunnel route dns meallink meals.yourdomain.com
   ```
3. Configure `~/.cloudflared/config.yml` pointing `meals.yourdomain.com` to `http://127.0.0.1:8000`.
4. Add to your local `.env`:
   ```env
   CLOUDFLARE_TUNNEL_NAME=meallink
   CLOUDFLARE_PUBLIC_URL=https://meals.yourdomain.com
   ```
   *(Or use `CLOUDFLARE_TUNNEL_TOKEN` from Cloudflare Zero Trust dashboard — never commit `.env`!)*

---

## Offline Behavior

When your laptop has **no internet connection**:
- **Localhost** (`http://127.0.0.1:8000`) continues working 100%.
- **LAN / Same Wi-Fi** (`http://<laptop-ip>:8000`) continues working 100% for phones/laptops on the same router/hotspot.
- **Database operations** on XAMPP MySQL continue working 100%.
- **Public HTTPS access** is **unavailable** while your laptop is asleep/off or disconnected from the internet.

---

## Switching Wi-Fi Networks (Dynamic LAN IP)

Your laptop's LAN IP changes whenever you join a different Wi-Fi network (for example `192.168.0.103` at home vs `192.168.43.x` on a phone hotspot). No code edits are needed:
- Simply re-run `start_meallink.bat` (or check `ipconfig`) to see the new LAN URL.
- Ensure the new Wi-Fi profile is set to **Private** in Windows Network Settings so the firewall rule allows port `8000`.

---

## Security Checklist

- Port `3306` is **never** opened in Windows Firewall or exposed via Cloudflare Tunnel.
- No database credentials are hardcoded or committed (`.env` is gitignored and dockerignored).
- `/docs`, `/redoc`, and `/openapi.json` are disabled when `APP_ENV=production`.
- Password hashing uses PBKDF2-HMAC-SHA256; sessions use random 48-byte URL-safe tokens stored in `user_sessions`.
- All customer/manager/staff endpoints enforce role-based access control (`require_roles`).
- Note: MealLink currently uses email/role quick sign-in per your existing design; consider keeping the tunnel off when unused if you share the link publicly, and never share demo manager/staff links publicly without proper passwords.

---

## Testing Checklist

1. **Localhost:** Open `http://127.0.0.1:8000/` and `http://127.0.0.1:8000/api/health` → expect `{"status":"ok",...}`.
2. **Public docs disabled:** Confirm `http://127.0.0.1:8000/docs` returns `404`.
3. **LAN device:** Connect phone/second laptop to the **same Wi-Fi**, open `http://<lan-ip>:8000/`.
4. **Public HTTPS:** Turn off Wi-Fi on your phone (use **mobile data**), open the `https://....trycloudflare.com` URL.
5. **Offline test:** Disconnect internet on laptop, run `start_meallink.bat`, confirm `[OFFLINE]` message and that `http://127.0.0.1:8000/` and LAN access continue working.

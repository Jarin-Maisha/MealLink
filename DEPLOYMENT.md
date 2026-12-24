# Deploying MealLink to Fly.io

This guide deploys the full **MealLink** application (FastAPI backend + static HTML/CSS/JS frontend) to **Fly.io** connected to a **cloud MySQL-compatible database** over TLS.

## Architecture

- **Fly.io App (`sin` region, HTTPS enforced):** Serves FastAPI (`/api/*`), Swagger UI (`/docs`), and the static frontend (`/`, `/auth.html`, `/customer.html`, `/manager.html`, `/staff.html`, `/css`, `/js`, `/assets`).
- **Cloud Database (free tier, TLS enabled):** External managed MySQL/MariaDB/TiDB database (e.g., **TiDB Cloud Serverless** or **Aiven for MySQL**). Your local XAMPP MariaDB is **not** used in production.
- **Secrets:** All database credentials are stored securely via `fly secrets set` — never committed to code or copied into the Docker image.

---

## Step 1: Install the Fly.io CLI (`flyctl`) on Windows

Open PowerShell and run:

```powershell
pwsh -Command "iwr https://fly.io/install.ps1 -useb | iex"
```

If you don't have `pwsh`, run directly in Windows PowerShell 5.1:

```powershell
iwr https://fly.io/install.ps1 -useb | iex
```

Close and reopen your terminal, then verify:

```powershell
flyctl version
```

---

## Step 2: Create a Free Cloud MySQL-Compatible Database

### Option A (Recommended): TiDB Cloud Serverless (Free, MySQL 8 compatible, TLS via standard root CA)
1. Go to <https://tidbcloud.com/> and sign up (free tier, no credit card required).
2. Create a **Serverless** cluster in **Singapore (`ap-southeast-1`)** so latency to Fly.io `sin` is minimal.
3. Click **Connect** and note your connection details:
   - `DB_HOST` (e.g. `gateway01.ap-southeast-1.prod.aws.tidbcloud.com`)
   - `DB_PORT` (`4000`)
   - `DB_USER` (e.g. `xxxxx.root`)
   - `DB_PASSWORD` (generated password — copy it securely)
   - `DB_NAME` (`test` or create a new database named `meallink_db` in the TiDB SQL Editor)
4. Standard root CA certificates work out of the box with `DB_SSL=true`.

### Option B: Aiven for MySQL (Free tier)
1. Go to <https://aiven.io/> and create a free MySQL service.
2. Note `Host`, `Port`, `User`, `Password`, and `Database` (`defaultdb`).
3. Note: if your provider requires a custom CA certificate, download `ca.pem` and pass it as `DB_SSL_CA` (do **not** commit `*.pem` files — they are gitignored and dockerignored).

---

## Step 3: Sign In to Fly.io & Create the App

```powershell
flyctl auth login
```

Create the app (replace `meallink-app` with a globally unique name if it's already taken, and update `app = "..."` in `fly.toml` to match):

```powershell
flyctl apps create meallink-app
```

*(Note: Fly.io may prompt for billing verification on some accounts. Review Fly.io's current plan terms before enabling paid resources. `fly.toml` is configured with `auto_stop_machines = "stop"`, `min_machines_running = 0`, 1 shared CPU, and 512 MB RAM to minimize usage.)*

---

## Step 4: Set Production Secrets (Never in Source Code)

Replace the placeholder values with your real cloud database credentials:

```powershell
flyctl secrets set `
  DB_HOST="YOUR_CLOUD_DB_HOST" `
  DB_PORT="4000" `
  DB_USER="YOUR_CLOUD_DB_USER" `
  DB_PASSWORD="YOUR_CLOUD_DB_PASSWORD" `
  DB_NAME="meallink_db" `
  DB_SSL="true"
```

*(Alternatively, you can pass a single `DATABASE_URL="mysql://USER:PASS@HOST:PORT/DB_NAME"` secret plus `DB_SSL="true"`.)*

---

## Step 5: Deploy MealLink to Fly.io

From the project root (`MealLink/`):

```powershell
flyctl deploy
```

Fly.io will build the `Dockerfile` remotely (no local Docker required!), push the image, attach the secrets, and expose your app at:

`https://<your-app-name>.fly.dev`

---

## Step 6: Initialize the Cloud Database (Schema + Seed Data)

`scripts/init_cloud_db.py` imports your exact `database/schema.sql` (28 tables + 4 views) and `database/seed.sql` **without modifying either file**, automatically adapting the target database name to `DB_NAME` and refusing to overwrite an already-populated database unless `--force` is passed.

Run it directly inside the deployed Fly.io container (uses your Fly secrets safely — no credentials on your terminal command line!):

```powershell
flyctl ssh console -C "python scripts/init_cloud_db.py"
```

*(To import schema only without demo seed data, add `--schema-only`.)*

---

## Step 7: Verify the Live Application

Check both health endpoints and open your live site:

```powershell
curl https://<your-app-name>.fly.dev/api/live
curl https://<your-app-name>.fly.dev/api/health
```

Expected `/api/health` response:

```json
{"status":"ok","database":{"tables_ok":32,"db_name":"meallink_db"}}
```

Then open in your browser:
- **Landing Menu:** `https://<your-app-name>.fly.dev/`
- **Login / Register:** `https://<your-app-name>.fly.dev/auth.html`
- **API Docs (Swagger):** `https://<your-app-name>.fly.dev/docs`

---

## Local Development (Unchanged)

Local XAMPP MariaDB continues to work identically because `DB_SSL` defaults to `false`:

```powershell
Copy-Item .env.example .env
.\venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

## Useful Troubleshooting Commands

```powershell
flyctl status          # Machine status & health
flyctl logs            # Live server logs
flyctl secrets list    # Verify secret names (values stay hidden)
flyctl ssh console     # Shell into running container
```

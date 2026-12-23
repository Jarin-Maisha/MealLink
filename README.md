# MealLink — Monthly Meal Management System

> **“Your Meals, Your Budget, Your Way.”**

MealLink connects hostel and dormitory residents with partner restaurants offering monthly meal plans. It features a clean food-themed HTML/CSS/Vanilla JS frontend, a Python + FastAPI backend, and a relational XAMPP MariaDB database (manageable via phpMyAdmin).

## Technology Stack

- **Frontend:** HTML, CSS, Vanilla JavaScript (separate files in `frontend/`)
- **Backend:** Python + FastAPI (`backend/`)
- **Database:** XAMPP MariaDB / MySQL-compatible (`database/schema.sql`, `database/seed.sql`)
- **Database UI:** phpMyAdmin
- **No PHP used.**

## Category Colour Identities

- **Seafood:** `#E9824B` (peach / coral / orange)
- **Vegetarian:** `#527C43` (sage / leafy / forest green)
- **BBQ / Meat:** `#925344` (terracotta / smoky brown / burgundy)

## Quick Setup Guide

### 1. Start XAMPP MariaDB & Import Database
1. Open **XAMPP Control Panel** and start **Apache** (for phpMyAdmin) and **MySQL (MariaDB)**.
2. Open **phpMyAdmin** (`http://localhost/phpmyadmin`) **or** run via terminal:
   ```powershell
   C:\xampp\mysql\bin\mysql.exe -u root < database\schema.sql
   C:\xampp\mysql\bin\mysql.exe -u root < database\seed.sql
   ```
   This creates `meallink_db` with all 26 relational tables (weak entities, composite keys, disjoint & overlapping specializations, multivalued attributes, M:N relationships, constraints) plus 4 derived SQL views:
   - `v_subscription_financials` (`total_spent`, `remaining_budget`, `budget_used_pct`)
   - `v_invoice_balances` (`invoice_total`, `total_paid`, `outstanding_balance`)
   - `v_meal_preparation_summary` (`wasted_qty = prepared_qty - actual_qty`)
   - `v_dish_quality_stats` (ratings, freshness, taste, portion, complaints)

### 2. Configure Environment
Copy `.env.example` to `.env` and adjust credentials if your MariaDB root user has a password:
```powershell
Copy-Item .env.example .env
```

### 3. Install Python Dependencies
```powershell
.\venv\Scripts\python.exe -m pip install -r requirements.txt
```

### 4. Run FastAPI Server
```powershell
.\venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```
Open:
- **App / Landing Menu:** http://127.0.0.1:8000/
- **Login / Register:** http://127.0.0.1:8000/auth.html
- **API Docs (Swagger):** http://127.0.0.1:8000/docs
- **Health Check:** http://127.0.0.1:8000/api/health

## Demo Login Accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| Customer (Gold Member, Shellfish allergy) | `amina@meallink.edu` | `customer123` |
| Customer (Silver Member, Vegetarian & Lactose-Free) | `rafiq@meallink.edu` | `customer123` |
| Customer (Regular) | `nadia@meallink.edu` | `customer123` |
| Restaurant Manager (Coral Harbor Kitchen) | `manager@meallink.edu` | `manager123` |
| Restaurant Staff (Coral Harbor Kitchen) | `staff@meallink.edu` | `staff123` |

## Implemented Features (All 9 Core + Extension)

### Core Features
1. **Monthly Meal Calendar** — Breakfast, Lunch, Dinner, Snacks; cutoff & quantity enforcement.
2. **Monthly Meal Planning** — Publish plans, subscribe (1 active per customer+plan+month), enforce monthly meal limits, notify on menu changes.
3. **Monthly Budget Management** — Set budget, daily/weekly expenses, derived remaining budget, alerts at ≥80% / >100%.
4. **Monthly Payment Management** — Dynamic monthly invoices, full & partial payments, transaction refs, digital receipts, payment reminders.
5. **Daily Food Consumption Records** — Tracks received meals only, calories, dish breakdown, monthly summary.
6. **Restaurant Food Preparation Management** — Raw ingredient forecasting, prepared/served/actual/leftover tracking, derived `wasted_qty`.
7. **Meal Confirmation and Tracking** — Confirm delivered/collected/partial/missed ($0 charged for missed), substitutions & adjustments.

### Extension Features
8. **Meal Preferences and Personalization** — Multivalued diet restrictions, M:N allergies with severity, favorite/avoid dishes, pre-booking allergen conflict warnings.
9. **Customer Feedback and Meal Quality Management** — Multi-axis ratings (overall/taste/freshness/portion) only for delivered meals, 1 review per delivery, complaint tracking, manager replies, monthly dish quality report.

## Folder Structure

```
MealLink/
├── database/
│   ├── schema.sql
│   └── seed.sql
├── backend/
│   ├── config.py
│   ├── db.py
│   ├── security.py
│   ├── schemas.py
│   ├── main.py
│   └── routers/
│       ├── auth.py
│       ├── catalog.py
│       ├── customer.py
│       ├── manager.py
│       └── staff.py
├── frontend/
│   ├── index.html
│   ├── auth.html
│   ├── customer.html
│   ├── manager.html
│   ├── staff.html
│   ├── css/styles.css
│   ├── js/
│   │   ├── api.js
│   │   ├── components.js
│   │   ├── landing.js
│   │   ├── auth.js
│   │   ├── customer.js
│   │   ├── manager.js
│   │   └── staff.js
│   └── assets/images/
└── requirements.txt
```

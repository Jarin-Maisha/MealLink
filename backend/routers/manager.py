from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymysql.err import IntegrityError
from ..db import db_cursor, execute, fetch_all, fetch_one
from ..schemas import (
    AdjustmentCreateRequest,
    DailyMenuUpsertRequest,
    FeedbackResponseRequest,
    MealItemCreateRequest,
    MealPlanCreateRequest,
    MenuEntryCreateRequest,
    MenuEntryUpdateRequest,
    PaymentStatusUpdateRequest,
)
from ..security import require_roles

router = APIRouter(prefix="/api/manager", tags=["Restaurant Manager"])


def current_month_str() -> str:
    return datetime.now().strftime("%Y-%m")


def compute_restaurant_confirmed_revenue(rid: int, month: str) -> float:
    txn_row = fetch_one(
        """
        SELECT COALESCE(SUM(amount), 0) AS total
        FROM payment_transactions
        WHERE restaurant_id = %s AND billing_month = %s AND payment_status = 'paid'
        """,
        (rid, month),
    )
    leg_row = fetch_one(
        """
        SELECT COALESCE(SUM(p.amount), 0) AS total
        FROM payments p
        JOIN invoices i ON i.invoice_id = p.invoice_id
        JOIN subscriptions s ON s.subscription_id = i.subscription_id
        JOIN meal_plans mp ON mp.plan_id = s.plan_id
        WHERE mp.restaurant_id = %s AND i.billing_month = %s AND p.verification_status = 'paid'
        """,
        (rid, month),
    )
    return round(float((txn_row or {}).get("total") or 0) + float((leg_row or {}).get("total") or 0), 2)


@router.get("/overview")
def manager_overview(
    month: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(require_roles("manager")),
):
    month = month or current_month_str()
    rid = user["restaurant_id"]
    restaurant = fetch_one("SELECT * FROM restaurants WHERE restaurant_id = %s", (rid,))
    kpis = fetch_one(
        """
        SELECT
            (SELECT COUNT(*) FROM subscriptions s JOIN meal_plans mp ON mp.plan_id = s.plan_id
             WHERE mp.restaurant_id = %s AND s.status = 'active' AND s.month_year = %s) AS active_subscribers,
            (SELECT COALESCE(SUM(mb.quantity), 0) FROM meal_bookings mb
             WHERE mb.restaurant_id = %s AND mb.status <> 'cancelled'
               AND DATE_FORMAT(mb.menu_date, '%%Y-%%m') = %s) AS total_bookings,
            (SELECT COALESCE(SUM(prepared_qty - actual_qty), 0) FROM meal_preparations
             WHERE restaurant_id = %s AND DATE_FORMAT(prep_date, '%%Y-%%m') = %s) AS total_wasted_portions,
            (SELECT ROUND(AVG(f.rating), 1) FROM feedback f
             JOIN delivery_records dr ON dr.record_id = f.record_id
             WHERE dr.restaurant_id = %s AND DATE_FORMAT(dr.menu_date, '%%Y-%%m') = %s) AS avg_rating,
            (SELECT COUNT(*) FROM meal_issues
             WHERE restaurant_id = %s AND resolution_status <> 'resolved') AS open_issues
        """,
        (rid, month, rid, month, rid, month, rid, month, rid),
    )
    if kpis is not None:
        kpis["delivered_revenue"] = compute_restaurant_confirmed_revenue(rid, month)
    upcoming_menus = fetch_all(
        """
        SELECT dm.*, COUNT(me.entry_no) AS entry_count,
               COALESCE(SUM(bk.booked_qty), 0) AS expected_customers
        FROM daily_menus dm
        LEFT JOIN menu_entries me
          ON me.restaurant_id = dm.restaurant_id AND me.menu_date = dm.menu_date
        LEFT JOIN (
            SELECT restaurant_id, menu_date, entry_no, SUM(quantity) AS booked_qty
            FROM meal_bookings WHERE status <> 'cancelled'
            GROUP BY restaurant_id, menu_date, entry_no
        ) bk ON bk.restaurant_id = me.restaurant_id AND bk.menu_date = me.menu_date AND bk.entry_no = me.entry_no
        WHERE dm.restaurant_id = %s AND DATE_FORMAT(dm.menu_date, '%%Y-%%m') = %s
        GROUP BY dm.restaurant_id, dm.menu_date
        ORDER BY dm.menu_date DESC
        LIMIT 12
        """,
        (rid, month),
    )
    return {"restaurant": restaurant, "month": month, "kpis": kpis, "menus": upcoming_menus}


# --- Meal Plans CRUD ---
@router.get("/plans")
def get_plans(user: dict = Depends(require_roles("manager"))):
    rows = fetch_all(
        """
        SELECT mp.*,
               COUNT(DISTINCT CASE WHEN s.status = 'active' THEN s.subscription_id END) AS active_subscribers
        FROM meal_plans mp
        LEFT JOIN subscriptions s ON s.plan_id = mp.plan_id
        WHERE mp.restaurant_id = %s
        GROUP BY mp.plan_id
        ORDER BY mp.plan_id DESC
        """,
        (user["restaurant_id"],),
    )
    return {"plans": rows}


@router.post("/plans")
def create_plan(payload: MealPlanCreateRequest, user: dict = Depends(require_roles("manager"))):
    plan_id = execute(
        """
        INSERT INTO meal_plans (restaurant_id, plan_name, meals_per_month, monthly_price, meal_slots, description, is_active)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        """,
        (
            user["restaurant_id"],
            payload.plan_name.strip(),
            payload.meals_per_month,
            payload.monthly_price,
            payload.meal_slots,
            payload.description,
            1 if payload.is_active else 0,
        ),
    )
    return {"message": "Meal plan created.", "plan_id": plan_id}


@router.put("/plans/{plan_id}")
def update_plan(plan_id: int, payload: MealPlanCreateRequest, user: dict = Depends(require_roles("manager"))):
    plan = fetch_one(
        "SELECT plan_id FROM meal_plans WHERE plan_id = %s AND restaurant_id = %s",
        (plan_id, user["restaurant_id"]),
    )
    if not plan:
        raise HTTPException(status_code=404, detail="Meal plan not found.")
    execute(
        """
        UPDATE meal_plans
        SET plan_name = %s, meals_per_month = %s, monthly_price = %s,
            meal_slots = %s, description = %s, is_active = %s
        WHERE plan_id = %s
        """,
        (
            payload.plan_name.strip(),
            payload.meals_per_month,
            payload.monthly_price,
            payload.meal_slots,
            payload.description,
            1 if payload.is_active else 0,
            plan_id,
        ),
    )
    return {"message": "Meal plan updated."}


# --- Meal Items (Dishes) CRUD ---
@router.get("/items")
def get_items(user: dict = Depends(require_roles("manager"))):
    rows = fetch_all(
        """
        SELECT mi.*,
               GROUP_CONCAT(DISTINCT a.name ORDER BY a.name SEPARATOR ', ') AS allergens,
               GROUP_CONCAT(DISTINCT a.allergen_id ORDER BY a.allergen_id) AS allergen_ids_csv
        FROM meal_items mi
        LEFT JOIN meal_item_allergens mia ON mia.item_id = mi.item_id
        LEFT JOIN allergens a ON a.allergen_id = mia.allergen_id
        WHERE mi.restaurant_id = %s
        GROUP BY mi.item_id
        ORDER BY FIELD(mi.category, 'Seafood', 'Vegetarian', 'BBQ / Meat'), mi.item_id DESC
        """,
        (user["restaurant_id"],),
    )
    return {"items": rows}


@router.post("/items")
def create_item(payload: MealItemCreateRequest, user: dict = Depends(require_roles("manager"))):
    default_imgs = {
        "Seafood": "/assets/images/Cingri.jpeg",
        "Vegetarian": "/assets/images/Vegplate.jpeg",
        "BBQ / Meat": "/assets/images/kala.jpeg",
    }
    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            INSERT INTO meal_items (
                restaurant_id, item_name, category, description, availability_status,
                calories, price, image_url, highlight_1, highlight_2, highlight_3,
                is_vegetarian, is_non_veg, is_gluten_free, is_keto, is_lactose_free, protein_g, carbs_g
            ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
            """,
            (
                user["restaurant_id"],
                payload.item_name.strip(),
                payload.category,
                payload.description.strip(),
                payload.availability_status,
                payload.calories,
                payload.price,
                payload.image_url or default_imgs[payload.category],
                payload.highlight_1,
                payload.highlight_2,
                payload.highlight_3,
                int(payload.is_vegetarian),
                int(payload.is_non_veg),
                int(payload.is_gluten_free),
                int(payload.is_keto),
                int(payload.is_lactose_free),
                payload.protein_g,
                payload.carbs_g,
            ),
        )
        item_id = cur.lastrowid
        for aid in set(payload.allergen_ids):
            cur.execute(
                "INSERT INTO meal_item_allergens (item_id, allergen_id) VALUES (%s, %s)",
                (item_id, int(aid)),
            )
    return {"message": "Dish added to menu catalog.", "item_id": item_id}


@router.put("/items/{item_id}")
def update_item(item_id: int, payload: MealItemCreateRequest, user: dict = Depends(require_roles("manager"))):
    item = fetch_one(
        "SELECT item_id, image_url FROM meal_items WHERE item_id = %s AND restaurant_id = %s",
        (item_id, user["restaurant_id"]),
    )
    if not item:
        raise HTTPException(status_code=404, detail="Dish not found.")
    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            UPDATE meal_items
            SET item_name=%s, category=%s, description=%s, availability_status=%s,
                calories=%s, price=%s, image_url=%s, highlight_1=%s, highlight_2=%s, highlight_3=%s,
                is_vegetarian=%s, is_non_veg=%s, is_gluten_free=%s, is_keto=%s, is_lactose_free=%s,
                protein_g=%s, carbs_g=%s
            WHERE item_id=%s
            """,
            (
                payload.item_name.strip(),
                payload.category,
                payload.description.strip(),
                payload.availability_status,
                payload.calories,
                payload.price,
                payload.image_url or item["image_url"],
                payload.highlight_1,
                payload.highlight_2,
                payload.highlight_3,
                int(payload.is_vegetarian),
                int(payload.is_non_veg),
                int(payload.is_gluten_free),
                int(payload.is_keto),
                int(payload.is_lactose_free),
                payload.protein_g,
                payload.carbs_g,
                item_id,
            ),
        )
        cur.execute("DELETE FROM meal_item_allergens WHERE item_id = %s", (item_id,))
        for aid in set(payload.allergen_ids):
            cur.execute(
                "INSERT INTO meal_item_allergens (item_id, allergen_id) VALUES (%s, %s)",
                (item_id, int(aid)),
            )
    return {"message": "Dish updated successfully."}


# --- Daily Menus & Menu Entries ---
@router.get("/daily-menus")
def list_menus(
    month: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(require_roles("manager")),
):
    month = month or current_month_str()
    rid = user["restaurant_id"]
    menus = fetch_all(
        """
        SELECT dm.*,
               (NOW() <= dm.booking_cutoff_time) AS booking_open,
               (NOW() <= dm.modify_cutoff_time) AS modify_open
        FROM daily_menus dm
        WHERE dm.restaurant_id = %s AND DATE_FORMAT(dm.menu_date, '%%Y-%%m') = %s
        ORDER BY dm.menu_date DESC
        """,
        (rid, month),
    )
    entries = fetch_all(
        """
        SELECT me.*, mi.item_name, mi.category, mi.price AS base_price,
               dm.booking_cutoff_time, dm.modify_cutoff_time,
               (NOW() <= dm.booking_cutoff_time) AS booking_open,
               (NOW() <= dm.modify_cutoff_time) AS modify_open,
               COALESCE(bk.booked_qty, 0) AS booked_qty
        FROM menu_entries me
        JOIN daily_menus dm ON dm.restaurant_id = me.restaurant_id AND dm.menu_date = me.menu_date
        JOIN meal_items mi ON mi.item_id = me.item_id
        LEFT JOIN (
            SELECT restaurant_id, menu_date, entry_no, SUM(quantity) AS booked_qty
            FROM meal_bookings WHERE status <> 'cancelled'
            GROUP BY restaurant_id, menu_date, entry_no
        ) bk ON bk.restaurant_id = me.restaurant_id AND bk.menu_date = me.menu_date AND bk.entry_no = me.entry_no
        WHERE me.restaurant_id = %s AND DATE_FORMAT(me.menu_date, '%%Y-%%m') = %s
        ORDER BY me.menu_date DESC, FIELD(me.meal_slot, 'Breakfast', 'Lunch', 'Dinner', 'Snacks'), me.entry_no
        """,
        (rid, month),
    )
    return {"menus": menus, "entries": entries, "server_now": datetime.now().strftime("%Y-%m-%d %H:%M:%S")}


@router.post("/daily-menus")
def upsert_daily_menu(payload: DailyMenuUpsertRequest, user: dict = Depends(require_roles("manager"))):
    rid = user["restaurant_id"]
    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            INSERT INTO daily_menus (restaurant_id, menu_date, modify_cutoff_time, booking_cutoff_time, notes)
            VALUES (%s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
              modify_cutoff_time = VALUES(modify_cutoff_time),
              booking_cutoff_time = VALUES(booking_cutoff_time),
              notes = VALUES(notes)
            """,
            (rid, payload.menu_date, payload.modify_cutoff_time, payload.booking_cutoff_time, payload.notes),
        )
        # Notify active subscribers of menu change
        cur.execute(
            """
            SELECT DISTINCT s.customer_id, u.user_id
            FROM subscriptions s
            JOIN meal_plans mp ON mp.plan_id = s.plan_id
            LEFT JOIN users u ON u.customer_id = s.customer_id
            WHERE mp.restaurant_id = %s AND s.status = 'active'
            """,
            (rid,),
        )
        subs = cur.fetchall()
        for s in subs:
            cur.execute(
                """
                INSERT INTO notifications (customer_id, user_id, category, title, message)
                VALUES (%s, %s, 'menu_change', %s, %s)
                """,
                (
                    s["customer_id"],
                    s["user_id"],
                    f"Menu Updated: {payload.menu_date}",
                    payload.notes or f"Daily menu & cutoff times updated for {payload.menu_date}.",
                ),
            )
    return {"message": f"Daily menu saved for {payload.menu_date} and subscribers notified."}


@router.post("/menu-entries")
def add_menu_entry(payload: MenuEntryCreateRequest, user: dict = Depends(require_roles("manager"))):
    rid = user["restaurant_id"]
    with db_cursor(commit=True) as cur:
        cur.execute(
            "SELECT menu_date, booking_cutoff_time, modify_cutoff_time FROM daily_menus WHERE restaurant_id = %s AND menu_date = %s",
            (rid, payload.menu_date),
        )
        dm = cur.fetchone()
        if not dm:
            raise HTTPException(
                status_code=400,
                detail=f"Create the Daily Menu for {payload.menu_date} first (cutoff times required).",
            )
        # Enforce Booking Cutoff on backend for menu entry creation
        if datetime.now() > dm["booking_cutoff_time"]:
            raise HTTPException(
                status_code=400,
                detail=f"Booking cutoff time ({dm['booking_cutoff_time']}) has expired for {payload.menu_date}. New menu entries cannot be added.",
            )
        cur.execute(
            "SELECT item_name FROM meal_items WHERE item_id = %s AND restaurant_id = %s",
            (payload.item_id, rid),
        )
        item = cur.fetchone()
        if not item:
            raise HTTPException(status_code=404, detail="Dish not found in your restaurant.")
        cur.execute(
            "SELECT COALESCE(MAX(entry_no), 0) + 1 AS next_no FROM menu_entries WHERE restaurant_id = %s AND menu_date = %s",
            (rid, payload.menu_date),
        )
        next_no = int(cur.fetchone()["next_no"])
        cur.execute(
            """
            INSERT INTO menu_entries (restaurant_id, menu_date, entry_no, item_id, meal_slot, available_qty, price_on_day)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            """,
            (rid, payload.menu_date, next_no, payload.item_id, payload.meal_slot, payload.available_qty, payload.price_on_day),
        )
    return {"message": f"Added {item['item_name']} as entry #{next_no}.", "entry_no": next_no}


@router.put("/menu-entries/{menu_date}/{entry_no}")
def update_menu_entry(
    menu_date: str,
    entry_no: int,
    payload: MenuEntryUpdateRequest,
    user: dict = Depends(require_roles("manager")),
):
    rid = user["restaurant_id"]
    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            SELECT me.*, dm.modify_cutoff_time,dm.booking_cutoff_time
            FROM menu_entries me
            JOIN daily_menus dm ON dm.restaurant_id = me.restaurant_id AND dm.menu_date = me.menu_date
            WHERE me.restaurant_id = %s AND me.menu_date = %s AND me.entry_no = %s
            FOR UPDATE
            """,
            (rid, menu_date, entry_no),
        )
        existing = cur.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Menu entry not found.")

        # Enforce Modify Cutoff independently on backend for menu entry modification
        if datetime.now() > existing["modify_cutoff_time"]:
            raise HTTPException(
                status_code=400,
                detail=f"Modification cutoff time ({existing['modify_cutoff_time']}) has expired for {menu_date}. Menu entries cannot be modified.",
            )
        if datetime.now() > existing["booking_cutoff_time"]:
            raise HTTPException(status_code=400, detail="Booking cutoff has expired.")
        new_item_id = payload.item_id if payload.item_id is not None else existing["item_id"]
        if payload.item_id is not None:
            cur.execute("SELECT item_id FROM meal_items WHERE item_id = %s AND restaurant_id = %s", (new_item_id, rid))
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Dish not found in your restaurant.")

        cur.execute(
            """
            UPDATE menu_entries
            SET item_id = %s, meal_slot = %s, available_qty = %s, price_on_day = %s
            WHERE restaurant_id = %s AND menu_date = %s AND entry_no = %s
            """,
            (
                new_item_id,
                payload.meal_slot or existing["meal_slot"],
                payload.available_qty if payload.available_qty is not None else existing["available_qty"],
                payload.price_on_day if payload.price_on_day is not None else existing["price_on_day"],
                rid,
                menu_date,
                entry_no,
            ),
        )
    return {"message": f"Menu entry #{entry_no} for {menu_date} updated."}


# --- Subscriptions & Bookings Monitor (NO customer budget/spending exposed!) ---
@router.get("/subscriptions")
def monitor_subscriptions(
    month: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(require_roles("manager")),
):
    month = month or current_month_str()
    rows = fetch_all(
        """
        SELECT s.subscription_id, s.customer_id, c.name AS customer_name,
               c.email, c.phone, c.address, c.customer_type,
               s.plan_id, mp.plan_name, mp.restaurant_id, r.restaurant_name,
               mp.meals_per_month, mp.monthly_price,
               s.status, s.month_year, s.preferred_schedule,
               COALESCE(b_stats.active_booked_qty, 0) AS meals_booked,
               COALESCE(b_stats.cancelled_count, 0) AS meals_cancelled,
               COALESCE(d_stats.delivered_qty, 0) AS meals_delivered,
               CASE
                   WHEN EXISTS (
                       SELECT 1 FROM payment_transactions pt
                       WHERE pt.subscription_id = s.subscription_id
                         AND pt.transaction_type = 'meal_plan'
                         AND pt.payment_status = 'paid'
                   ) THEN 'active'
                   WHEN EXISTS (
                       SELECT 1 FROM payment_transactions pt
                       WHERE pt.subscription_id = s.subscription_id
                         AND pt.transaction_type = 'meal_plan'
                         AND pt.payment_status = 'unpaid'
                   ) THEN 'pending'
                   WHEN s.status = 'active' THEN 'active'
                   ELSE 'pending'
               END AS payment_status
        FROM subscriptions s
        JOIN customers c ON c.customer_id = s.customer_id
        JOIN meal_plans mp ON mp.plan_id = s.plan_id
        JOIN restaurants r ON r.restaurant_id = mp.restaurant_id
        LEFT JOIN (
            SELECT subscription_id,
                   SUM(CASE WHEN status <> 'cancelled' THEN quantity ELSE 0 END) AS active_booked_qty,
                   SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_count
            FROM meal_bookings
            GROUP BY subscription_id
        ) b_stats ON b_stats.subscription_id = s.subscription_id
        LEFT JOIN (
            SELECT mb.subscription_id,
                   SUM(CASE WHEN dr.confirmation_status IN ('delivered', 'collected', 'partial') THEN dr.qty_received ELSE 0 END) AS delivered_qty
            FROM delivery_records dr
            JOIN meal_bookings mb
              ON mb.restaurant_id = dr.restaurant_id
             AND mb.menu_date = dr.menu_date
             AND mb.entry_no = dr.entry_no
             AND mb.booking_no = dr.booking_no
            GROUP BY mb.subscription_id
        ) d_stats ON d_stats.subscription_id = s.subscription_id
        WHERE mp.restaurant_id = %s AND s.month_year = %s
        ORDER BY s.subscription_id DESC
        """,
        (user["restaurant_id"], month),
    )
    return {"subscriptions": rows}


@router.get("/bookings")
def monitor_bookings(
    date: Optional[str] = None,
    month: str = Query(default="2026-12", pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(require_roles("manager")),
):
    params: list = [user["restaurant_id"]]
    if date:
        cond = "AND mb.menu_date = %s"
        params.append(date)
    else:
        cond = "AND DATE_FORMAT(mb.menu_date, '%%Y-%%m') = %s"
        params.append(month)
    rows = fetch_all(
        f"""
        SELECT mb.*, s.status AS plan_status,c.name AS customer_name, c.address, me.meal_slot,
               mi.item_name, mi.category, dr.confirmation_status, dr.qty_received
        FROM meal_bookings mb
        JOIN subscriptions s ON s.subscription_id = mb.subscription_id
        JOIN customers c ON c.customer_id = s.customer_id
        JOIN menu_entries me
          ON me.restaurant_id = mb.restaurant_id AND me.menu_date = mb.menu_date AND me.entry_no = mb.entry_no
        JOIN meal_items mi ON mi.item_id = me.item_id
        LEFT JOIN delivery_records dr
          ON dr.restaurant_id = mb.restaurant_id AND dr.menu_date = mb.menu_date
         AND dr.entry_no = mb.entry_no AND dr.booking_no = mb.booking_no
        WHERE mb.restaurant_id = %s {cond}
        ORDER BY mb.menu_date DESC, FIELD(me.meal_slot, 'Breakfast', 'Lunch', 'Dinner', 'Snacks')
        """,
        params,
    )
    return {"bookings": rows}


# --- Ingredient Requirement Estimator ---
@router.get("/ingredients-estimate")
def estimate_ingredients(
    date: str = Query(default="2026-12-23", pattern=r"^\d{4}-\d{2}-\d{2}$"),
    user: dict = Depends(require_roles("manager")),
):
    rid = user["restaurant_id"]
    dish_totals = fetch_all(
        """
        SELECT me.meal_slot, mi.item_id, mi.item_name, mi.category,
               COALESCE(SUM(CASE WHEN mb.status <> 'cancelled' THEN mb.quantity ELSE 0 END), 0) AS expected_portions,
               me.available_qty
        FROM menu_entries me
        JOIN meal_items mi ON mi.item_id = me.item_id
        LEFT JOIN meal_bookings mb
          ON mb.restaurant_id = me.restaurant_id AND mb.menu_date = me.menu_date AND mb.entry_no = me.entry_no
        WHERE me.restaurant_id = %s AND me.menu_date = %s
        GROUP BY me.meal_slot, mi.item_id, mi.item_name, mi.category, me.available_qty
        ORDER BY FIELD(me.meal_slot, 'Breakfast', 'Lunch', 'Dinner', 'Snacks'), mi.item_name
        """,
        (rid, date),
    )
    ingredients = fetch_all(
        """
        SELECT ing.ingredient_id, ing.name, ing.unit,
               ROUND(SUM(mii.qty_per_portion * COALESCE(bk.qty, 0)), 1) AS total_required_booked,
               ROUND(SUM(mii.qty_per_portion * me.available_qty), 1) AS total_required_max_capacity
        FROM menu_entries me
        JOIN meal_item_ingredients mii ON mii.item_id = me.item_id
        JOIN ingredients ing ON ing.ingredient_id = mii.ingredient_id
        LEFT JOIN (
            SELECT restaurant_id, menu_date, entry_no, SUM(quantity) AS qty
            FROM meal_bookings WHERE status <> 'cancelled'
            GROUP BY restaurant_id, menu_date, entry_no
        ) bk ON bk.restaurant_id = me.restaurant_id AND bk.menu_date = me.menu_date AND bk.entry_no = me.entry_no
        WHERE me.restaurant_id = %s AND me.menu_date = %s
        GROUP BY ing.ingredient_id, ing.name, ing.unit
        ORDER BY total_required_booked DESC, ing.name
        """,
        (rid, date),
    )
    prep_summary = fetch_all(
        """
        SELECT * FROM v_meal_preparation_summary
        WHERE restaurant_id = %s AND prep_date = %s
        ORDER BY FIELD(meal_slot, 'Breakfast', 'Lunch', 'Dinner', 'Snacks'), item_name
        """,
        (rid, date),
    )
    return {
        "date": date,
        "dish_totals": dish_totals,
        "ingredients": ingredients,
        "preparations": prep_summary,
    }


# --- Invoices & Adjustments ---
@router.get("/invoices")
def manager_invoices(
    month: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(require_roles("manager")),
):
    month = month or current_month_str()
    rid = user["restaurant_id"]
    rows = fetch_all(
        """
        SELECT * FROM v_invoice_balances
        WHERE restaurant_id = %s AND billing_month = %s
        ORDER BY invoice_id DESC
        """,
        (rid, month),
    )
    adjustments = fetch_all(
        """
        SELECT ba.*, c.name AS customer_name
        FROM booking_adjustments ba
        JOIN subscriptions s ON s.subscription_id = ba.subscription_id
        JOIN meal_plans mp ON mp.plan_id = s.plan_id
        JOIN customers c ON c.customer_id = s.customer_id
        WHERE mp.restaurant_id = %s AND ba.billing_month = %s
        ORDER BY ba.created_at DESC
        """,
        (rid, month),
    )
    payment_transactions = fetch_all(
        """
        SELECT pt.*, c.name AS customer_name, mp.plan_name,
               s.status AS subscription_status, u.full_name AS verified_by_name
        FROM payment_transactions pt
        JOIN customers c ON c.customer_id = pt.customer_id
        LEFT JOIN subscriptions s ON s.subscription_id = pt.subscription_id
        LEFT JOIN meal_plans mp ON mp.plan_id = s.plan_id
        LEFT JOIN users u ON u.user_id = pt.verified_by_user_id
        WHERE pt.restaurant_id = %s AND pt.billing_month = %s
        ORDER BY pt.created_at DESC, pt.transaction_id DESC
        """,
        (rid, month),
    )
    invoice_payments = fetch_all(
        """
        SELECT p.*, i.billing_month, i.subscription_id, c.name AS customer_name,
               mp.plan_name, s.status AS subscription_status, u.full_name AS verified_by_name
        FROM payments p
        JOIN invoices i ON i.invoice_id = p.invoice_id
        JOIN subscriptions s ON s.subscription_id = i.subscription_id
        JOIN customers c ON c.customer_id = s.customer_id
        JOIN meal_plans mp ON mp.plan_id = s.plan_id
        LEFT JOIN users u ON u.user_id = p.verified_by_user_id
        WHERE mp.restaurant_id = %s AND i.billing_month = %s
        ORDER BY p.payment_date DESC
        """,
        (rid, month),
    )
    status_logs = fetch_all(
        """
        SELECT l.*, u.full_name AS changed_by_name
        FROM payment_status_logs l
        JOIN users u ON u.user_id = l.changed_by_user_id
        WHERE (l.source_type = 'payment_transaction' AND l.source_id IN (
                   SELECT transaction_id FROM payment_transactions WHERE restaurant_id = %s
               ))
           OR (l.source_type = 'invoice_payment' AND l.source_id IN (
                   SELECT p.payment_id FROM payments p
                   JOIN invoices i ON i.invoice_id = p.invoice_id
                   JOIN subscriptions s ON s.subscription_id = i.subscription_id
                   JOIN meal_plans mp ON mp.plan_id = s.plan_id
                   WHERE mp.restaurant_id = %s
               ))
        ORDER BY l.changed_at DESC, l.log_id DESC
        LIMIT 40
        """,
        (rid, rid),
    )
    confirmed_revenue = compute_restaurant_confirmed_revenue(rid, month)
    return {
        "month": month,
        "confirmed_revenue": confirmed_revenue,
        "payment_transactions": payment_transactions,
        "invoice_payments": invoice_payments,
        "status_logs": status_logs,
        "invoices": rows,
        "adjustments": adjustments,
    }


@router.put("/payment-transactions/{transaction_id}/status")
def update_payment_transaction_status(
    transaction_id: int,
    payload: PaymentStatusUpdateRequest,
    user: dict = Depends(require_roles("manager")),
):
    rid = user["restaurant_id"]
    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            SELECT pt.*, s.customer_id AS sub_customer_id, s.plan_id, s.month_year, mp.plan_name
            FROM payment_transactions pt
            LEFT JOIN subscriptions s ON s.subscription_id = pt.subscription_id
            LEFT JOIN meal_plans mp ON mp.plan_id = s.plan_id
            WHERE pt.transaction_id = %s AND pt.restaurant_id = %s
            FOR UPDATE
            """,
            (transaction_id, rid),
        )
        txn = cur.fetchone()
        if not txn:
            raise HTTPException(status_code=404, detail="Payment transaction not found for your restaurant.")

        old_status = txn["payment_status"]
        new_status = payload.payment_status
        reason = (payload.reason or "").strip() or (
            "Payment not received — marked Unpaid by manager" if new_status == "unpaid" else "Payment verified by manager"
        )

        # If restoring to 'paid' for a meal plan, ensure no duplicate active sub
        if new_status == "paid" and txn["transaction_type"] == "meal_plan" and txn["subscription_id"]:
            cur.execute(
                """
                SELECT subscription_id FROM subscriptions
                WHERE customer_id = %s AND plan_id = %s AND month_year = %s
                  AND status = 'active' AND subscription_id <> %s
                """,
                (txn["sub_customer_id"], txn["plan_id"], txn["month_year"], txn["subscription_id"]),
            )
            if cur.fetchone():
                raise HTTPException(
                    status_code=409,
                    detail="Another active subscription already exists for this customer, plan, and month.",
                )

        # Never delete the original payment record — update status & audit fields
        cur.execute(
            """
            UPDATE payment_transactions
            SET payment_status = %s,
                verified_by_user_id = %s,
                verified_at = NOW(),
                verification_note = %s
            WHERE transaction_id = %s
            """,
            (new_status, user["user_id"], reason, transaction_id),
        )

        cur.execute(
            """
            INSERT INTO payment_status_logs (source_type, source_id, old_status, new_status, reason, changed_by_user_id)
            VALUES ('payment_transaction', %s, %s, %s, %s, %s)
            """,
            (transaction_id, old_status, new_status, reason, user["user_id"]),
        )
        if txn["transaction_type"] == "cart":
            cur.execute(
                "UPDATE cart_items SET status = %s WHERE transaction_id = %s AND status <> 'removed'",
                ("in_cart" if new_status == "unpaid" else "paid", transaction_id),
            )
        # Synchronize booking/subscription status!
        if txn["transaction_type"] == "meal_plan" and txn["subscription_id"]:
            new_sub_status = "pending" if new_status == "unpaid" else "active"
            cur.execute(
                "UPDATE subscriptions SET status = %s WHERE subscription_id = %s",
                (new_sub_status, txn["subscription_id"]),
            )

        cur.execute(
            """
            INSERT INTO notifications (customer_id, category, title, message)
            VALUES (%s, 'payment', %s, %s)
            """,
            (
                txn["customer_id"],
                "Payment Status Updated: " + new_status.upper(),
                f"Invoice {txn['invoice_no']} ({txn['items_summary']}) was marked '{new_status}' by manager ({user['full_name']}). Reason: {reason}",
            ),
        )

    confirmed_rev = compute_restaurant_confirmed_revenue(rid, txn["billing_month"])
    return {
        "message": f"Transaction {txn['invoice_no']} marked as {new_status.upper()}. Status history recorded.",
        "confirmed_revenue": confirmed_rev,
    }


@router.put("/invoice-payments/{payment_id}/status")
def update_invoice_payment_status(
    payment_id: int,
    payload: PaymentStatusUpdateRequest,
    user: dict = Depends(require_roles("manager")),
):
    rid = user["restaurant_id"]
    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            SELECT p.*, i.invoice_id, i.subscription_id, i.billing_month, s.customer_id
            FROM payments p
            JOIN invoices i ON i.invoice_id = p.invoice_id
            JOIN subscriptions s ON s.subscription_id = i.subscription_id
            JOIN meal_plans mp ON mp.plan_id = s.plan_id
            WHERE p.payment_id = %s AND mp.restaurant_id = %s
            FOR UPDATE
            """,
            (payment_id, rid),
        )
        pay = cur.fetchone()
        if not pay:
            raise HTTPException(status_code=404, detail="Payment record not found for your restaurant.")

        old_status = pay["verification_status"]
        new_status = payload.payment_status
        reason = (payload.reason or "").strip() or (
            "Payment not received — marked Unpaid by manager" if new_status == "unpaid" else "Payment verified by manager"
        )

        # Preserve payment record, only update verification status
        cur.execute(
            """
            UPDATE payments
            SET verification_status = %s,
                verified_by_user_id = %s,
                verified_at = NOW(),
                verification_note = %s
            WHERE payment_id = %s
            """,
            (new_status, user["user_id"], reason, payment_id),
        )
        cur.execute(
            """
            INSERT INTO payment_status_logs (source_type, source_id, old_status, new_status, reason, changed_by_user_id)
            VALUES ('invoice_payment', %s, %s, %s, %s, %s)
            """,
            (payment_id, old_status, new_status, reason, user["user_id"]),
        )

        # Recalculate invoice status from verified paid payments only
        cur.execute(
            "SELECT COALESCE(SUM(amount), 0) AS verified_paid FROM payments WHERE invoice_id = %s AND verification_status = 'paid'",
            (pay["invoice_id"],),
        )
        verified_paid = float(cur.fetchone()["verified_paid"] or 0)
        cur.execute("SELECT invoice_total FROM v_invoice_balances WHERE invoice_id = %s", (pay["invoice_id"],))
        inv_total = float((cur.fetchone() or {}).get("invoice_total") or 0)
        if verified_paid <= 0.001:
            inv_status = "unpaid"
        elif verified_paid + 0.005 >= inv_total and inv_total > 0:
            inv_status = "paid"
        else:
            inv_status = "partial"
        cur.execute("UPDATE invoices SET status = %s WHERE invoice_id = %s", (inv_status, pay["invoice_id"]))

        # Synchronize subscription status when payment is corrected to unpaid
        if new_status == "unpaid" and verified_paid <= 0.001:
            cur.execute("UPDATE subscriptions SET status = 'pending' WHERE subscription_id = %s", (pay["subscription_id"],))
        elif new_status == "paid":
            cur.execute("UPDATE subscriptions SET status = 'active' WHERE subscription_id = %s AND status = 'pending'", (pay["subscription_id"],))

        cur.execute(
            """
            INSERT INTO notifications (customer_id, category, title, message)
            VALUES (%s, 'payment', %s, %s)
            """,
            (
                pay["customer_id"],
                "Payment Verification Updated: " + new_status.upper(),
                f"Receipt {pay['receipt_no']} (৳{float(pay['amount']):,.2f}) was marked '{new_status}' by manager ({user['full_name']}). Reason: {reason}",
            ),
        )

    confirmed_rev = compute_restaurant_confirmed_revenue(rid, pay["billing_month"])
    return {
        "message": f"Payment {pay['receipt_no']} marked as {new_status.upper()}. History logged.",
        "confirmed_revenue": confirmed_rev,
    }


@router.post("/invoices/generate")
def generate_invoice(
    subscription_id: int,
    billing_month: str = Query(..., pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(require_roles("manager")),
):
    sub = fetch_one(
        """
        SELECT s.* FROM subscriptions s
        JOIN meal_plans mp ON mp.plan_id = s.plan_id
        WHERE s.subscription_id = %s AND mp.restaurant_id = %s
        """,
        (subscription_id, user["restaurant_id"]),
    )
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription not found for your restaurant.")
    try:
        inv_id = execute(
            """
            INSERT INTO invoices (subscription_id, billing_month, issued_date, due_date, status, notes)
            VALUES (%s, %s, CURDATE(), LAST_DAY(STR_TO_DATE(CONCAT(%s, '-01'), '%%Y-%%m-%%d')), 'unpaid', 'Generated by restaurant manager')
            """,
            (subscription_id, billing_month, billing_month),
        )
    except IntegrityError:
        raise HTTPException(status_code=409, detail="Invoice already exists for this subscription and month.")
    return {"message": "Invoice generated.", "invoice_id": inv_id}


@router.post("/adjustments")
def create_adjustment(payload: AdjustmentCreateRequest, user: dict = Depends(require_roles("manager"))):
    sub = fetch_one(
        """
        SELECT s.* FROM subscriptions s
        JOIN meal_plans mp ON mp.plan_id = s.plan_id
        WHERE s.subscription_id = %s AND mp.restaurant_id = %s
        """,
        (payload.subscription_id, user["restaurant_id"]),
    )
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription not found.")
    adj_id = execute(
        """
        INSERT INTO booking_adjustments (
            subscription_id, restaurant_id, menu_date, entry_no, booking_no,
            billing_month, adjustment_type, amount, reason, created_by_user_id
        ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
        """,
        (
            payload.subscription_id,
            payload.restaurant_id,
            payload.menu_date,
            payload.entry_no,
            payload.booking_no,
            payload.billing_month,
            payload.adjustment_type,
            payload.amount,
            payload.reason.strip(),
            user["user_id"],
        ),
    )
    return {"message": "Adjustment recorded. Invoice totals updated dynamically.", "adjustment_id": adj_id}


# --- Feedback & Monthly Quality Reports ---
@router.get("/feedback")
def manager_feedback(
    month: str = Query(default="2026-12", pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(require_roles("manager")),
):
    rid = user["restaurant_id"]
    reviews = fetch_all(
        """
        SELECT f.*, c.name AS customer_name, mi.item_name, mi.category,
               dr.delivered_date, mb.menu_date
        FROM feedback f
        JOIN delivery_records dr ON dr.record_id = f.record_id
        JOIN meal_bookings mb
          ON mb.restaurant_id = dr.restaurant_id AND mb.menu_date = dr.menu_date
         AND mb.entry_no = dr.entry_no AND mb.booking_no = dr.booking_no
        JOIN menu_entries me
          ON me.restaurant_id = mb.restaurant_id AND me.menu_date = mb.menu_date AND me.entry_no = mb.entry_no
        JOIN meal_items mi ON mi.item_id = me.item_id
        JOIN customers c ON c.customer_id = f.customer_id
        WHERE dr.restaurant_id = %s AND DATE_FORMAT(dr.menu_date, '%%Y-%%m') = %s
        ORDER BY f.created_at DESC
        """,
        (rid, month),
    )
    quality_report = fetch_all(
        """
        SELECT * FROM v_dish_quality_stats
        WHERE restaurant_id = %s AND report_month = %s
        ORDER BY COALESCE(avg_rating, 0) DESC, total_deliveries DESC
        """,
        (rid, month),
    )
    return {"reviews": reviews, "quality_report": quality_report}


@router.post("/feedback/{feedback_id}/respond")
def respond_feedback(
    feedback_id: int,
    payload: FeedbackResponseRequest,
    user: dict = Depends(require_roles("manager")),
):
    fb = fetch_one(
        """
        SELECT f.feedback_id, f.customer_id
        FROM feedback f
        JOIN delivery_records dr ON dr.record_id = f.record_id
        WHERE f.feedback_id = %s AND dr.restaurant_id = %s
        """,
        (feedback_id, user["restaurant_id"]),
    )
    if not fb:
        raise HTTPException(status_code=404, detail="Feedback record not found.")
    execute(
        "UPDATE feedback SET restaurant_response = %s, responded_at = NOW() WHERE feedback_id = %s",
        (payload.restaurant_response.strip(), feedback_id),
    )
    execute(
        """
        INSERT INTO notifications (customer_id, category, title, message)
        VALUES (%s, 'feedback', 'Restaurant Responded to Your Review', %s)
        """,
        (fb["customer_id"], payload.restaurant_response.strip()),
    )
    return {"message": "Response saved and customer notified."}


# --- Customer Preferences & Allergies View ---
@router.get("/customer-preferences")
def view_customer_preferences(user: dict = Depends(require_roles("manager"))):
    rows = fetch_all(
        """
        SELECT DISTINCT c.customer_id, c.name, c.calorie_limit, c.customer_type,
               GROUP_CONCAT(DISTINCT dr.name ORDER BY dr.name SEPARATOR ', ') AS diet_restrictions,
               GROUP_CONCAT(DISTINCT CONCAT(a.name, ' (', ca.severity, ')') ORDER BY a.name SEPARATOR ', ') AS allergies,
               GROUP_CONCAT(DISTINCT CONCAT(mi.item_name, ' [', cmp.preference_type, ', ', cmp.portion_preference, ']')
                            ORDER BY mi.item_name SEPARATOR '; ') AS meal_preferences
        FROM customers c
        JOIN subscriptions s ON s.customer_id = c.customer_id
        JOIN meal_plans mp ON mp.plan_id = s.plan_id
        LEFT JOIN customer_diet_restrictions cdr ON cdr.customer_id = c.customer_id
        LEFT JOIN diet_restrictions dr ON dr.restriction_id = cdr.restriction_id
        LEFT JOIN customer_allergies ca ON ca.customer_id = c.customer_id
        LEFT JOIN allergens a ON a.allergen_id = ca.allergen_id
        LEFT JOIN customer_meal_preferences cmp ON cmp.customer_id = c.customer_id
        LEFT JOIN meal_items mi ON mi.item_id = cmp.item_id
        WHERE mp.restaurant_id = %s AND s.status = 'active'
        GROUP BY c.customer_id
        ORDER BY c.name
        """,
        (user["restaurant_id"],),
    )
    return {"customers": rows}

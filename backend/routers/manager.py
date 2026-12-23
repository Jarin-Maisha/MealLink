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
)
from ..security import require_roles

router = APIRouter(prefix="/api/manager", tags=["Restaurant Manager"])


@router.get("/overview")
def manager_overview(
    month: str = Query(default="2026-12", pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(require_roles("manager")),
):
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
            (SELECT COALESCE(SUM(dr.actual_cost), 0) FROM delivery_records dr
             WHERE dr.restaurant_id = %s AND dr.confirmation_status IN ('delivered','collected','partial')
               AND DATE_FORMAT(dr.menu_date, '%%Y-%%m') = %s) AS delivered_revenue,
            (SELECT COALESCE(SUM(prepared_qty - actual_qty), 0) FROM meal_preparations
             WHERE restaurant_id = %s AND DATE_FORMAT(prep_date, '%%Y-%%m') = %s) AS total_wasted_portions,
            (SELECT ROUND(AVG(f.rating), 2) FROM feedback f
             JOIN delivery_records dr ON dr.record_id = f.record_id
             WHERE dr.restaurant_id = %s AND DATE_FORMAT(dr.menu_date, '%%Y-%%m') = %s) AS avg_rating,
            (SELECT COUNT(*) FROM meal_issues
             WHERE restaurant_id = %s AND resolution_status <> 'resolved') AS open_issues
        """,
        (rid, month, rid, month, rid, month, rid, month, rid, month, rid),
    )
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
        "Seafood": "/assets/images/honey-garlic-salmon.jpg",
        "Vegetarian": "/assets/images/garden-harvest-bowl.jpg",
        "BBQ / Meat": "/assets/images/grilled-herb-chicken.jpg",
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
    month: str = Query(default="2026-12", pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(require_roles("manager")),
):
    rid = user["restaurant_id"]
    menus = fetch_all(
        """
        SELECT dm.*
        FROM daily_menus dm
        WHERE dm.restaurant_id = %s AND DATE_FORMAT(dm.menu_date, '%%Y-%%m') = %s
        ORDER BY dm.menu_date DESC
        """,
        (rid, month),
    )
    entries = fetch_all(
        """
        SELECT me.*, mi.item_name, mi.category, mi.price AS base_price,
               COALESCE(bk.booked_qty, 0) AS booked_qty
        FROM menu_entries me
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
    return {"menus": menus, "entries": entries}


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
            "SELECT menu_date FROM daily_menus WHERE restaurant_id = %s AND menu_date = %s",
            (rid, payload.menu_date),
        )
        if not cur.fetchone():
            raise HTTPException(
                status_code=400,
                detail=f"Create the Daily Menu for {payload.menu_date} first (cutoff times required).",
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


# --- Subscriptions & Bookings Monitor ---
@router.get("/subscriptions")
def monitor_subscriptions(
    month: str = Query(default="2026-12", pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(require_roles("manager")),
):
    rows = fetch_all(
        """
        SELECT v.*, c.email, c.phone, c.address, c.customer_type
        FROM v_subscription_financials v
        JOIN customers c ON c.customer_id = v.customer_id
        WHERE v.restaurant_id = %s AND v.month_year = %s
        ORDER BY v.subscription_id DESC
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
        SELECT mb.*, c.name AS customer_name, c.address, me.meal_slot,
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
    month: str = Query(default="2026-12", pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(require_roles("manager")),
):
    rows = fetch_all(
        """
        SELECT * FROM v_invoice_balances
        WHERE restaurant_id = %s AND billing_month = %s
        ORDER BY invoice_id DESC
        """,
        (user["restaurant_id"], month),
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
        (user["restaurant_id"], month),
    )
    return {"invoices": rows, "adjustments": adjustments}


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

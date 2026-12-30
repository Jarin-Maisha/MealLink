import secrets
from datetime import date, datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymysql.err import IntegrityError
from ..db import db_cursor, execute, fetch_all, fetch_one
from ..schemas import (
    BookingCreateRequest,
    BookingModifyRequest,
    BudgetUpdateRequest,
    CartItemAddRequest,
    CartPayRequest,
    CartSyncRequest,
    ConsumptionStatusUpdateRequest,
    CustomerDeliveryUpdateRequest,
    FeedbackCreateRequest,
    MealPlanPayRequest,
    PaymentCreateRequest,
    SubscribeRequest,
)
from ..security import require_roles
from .catalog import check_item_conflicts_for_customer

router = APIRouter(prefix="/api/customer", tags=["Customer Workspace"])


def current_month_str() -> str:
    return datetime.now().strftime("%Y-%m")


def today_str() -> str:
    return datetime.now().strftime("%Y-%m-%d")


def compute_customer_spending(customer_id: int, month: str) -> dict:
    """Compute customer actual spend ONLY from confirmed paid transactions."""
    subs = fetch_all(
        """
        SELECT subscription_id, monthly_budget, carried_fwd_credit, status, month_year
        FROM subscriptions
        WHERE customer_id = %s
        ORDER BY (month_year = %s) DESC, FIELD(status, 'active', 'pending', 'paused', 'expired', 'cancelled'), subscription_id DESC
        """,
        (customer_id, month),
    )
    active_for_month = [s for s in subs if s["month_year"] == month and s["status"] == "active"]
    primary_sub = active_for_month[0] if active_for_month else (
        next((s for s in subs if s["status"] == "active"), None)
        or next((s for s in subs if s["month_year"] == month), None)
    )
    initial_budget = round(
        float(primary_sub["monthly_budget"] or 0) + float(primary_sub["carried_fwd_credit"] or 0), 2
    ) if primary_sub else 0.0

    txn_rows = fetch_all(
        """
        SELECT transaction_type, COALESCE(SUM(amount), 0) AS total
        FROM payment_transactions
        WHERE customer_id = %s AND billing_month = %s AND payment_status = 'paid'
        GROUP BY transaction_type
        """,
        (customer_id, month),
    )
    txn_map = {r["transaction_type"]: float(r["total"] or 0) for r in txn_rows}
    meal_plan_txn_total = round(txn_map.get("meal_plan", 0.0), 2)
    cart_expenses = round(txn_map.get("cart", 0.0), 2)

    legacy_row = fetch_one(
        """
        SELECT COALESCE(SUM(p.amount), 0) AS total
        FROM payments p
        JOIN invoices i ON i.invoice_id = p.invoice_id
        JOIN subscriptions s ON s.subscription_id = i.subscription_id
        WHERE s.customer_id = %s AND i.billing_month = %s AND p.verification_status = 'paid'
        """,
        (customer_id, month),
    )
    legacy_invoice_payments = round(float((legacy_row or {}).get("total") or 0), 2)

    meal_plan_expenses = round(meal_plan_txn_total + legacy_invoice_payments, 2)
    total_actual_spend = round(meal_plan_expenses + cart_expenses, 2)
    remaining_budget = round(initial_budget - total_actual_spend, 2)
    is_over_budget = total_actual_spend > initial_budget if (initial_budget > 0 or total_actual_spend > 0) else False
    if initial_budget > 0:
        budget_used_pct = round((total_actual_spend / initial_budget) * 100, 1)
    elif total_actual_spend > 0:
        budget_used_pct = 100.0
    else:
        budget_used_pct = 0.0

    return {
        "month": month,
        "initial_budget": initial_budget,
        "monthly_budget": float(primary_sub["monthly_budget"]) if primary_sub else 0.0,
        "carried_fwd_credit": float(primary_sub["carried_fwd_credit"]) if primary_sub else 0.0,
        "meal_plan_txn_total": meal_plan_txn_total,
        "legacy_invoice_payments": legacy_invoice_payments,
        "meal_plan_expenses": meal_plan_expenses,
        "cart_expenses": cart_expenses,
        "total_actual_spend": total_actual_spend,
        "remaining_budget": remaining_budget,
        "is_over_budget": is_over_budget,
        "budget_used_pct": budget_used_pct,
    }


def maybe_create_budget_notification(customer_id: int, user_id: int, subscription_id: int) -> Optional[dict]:
    """Check derived spending vs monthly budget + credit; notify when >=80% or >100%."""
    fin = fetch_one(
        "SELECT * FROM v_subscription_financials WHERE subscription_id = %s",
        (subscription_id,),
    )
    if not fin:
        return None
    cap = (fin["monthly_budget"] or 0) + (fin["carried_fwd_credit"] or 0)
    if cap <= 0:
        return None
    pct = fin["budget_used_pct"] or 0
    if pct >= 100:
        title = "Monthly Budget Exceeded"
        msg = f"You have spent ৳{fin['total_spent']:,.0f} of your ৳{cap:,.0f} {fin['month_year']} budget ({pct:.1f}%)."
    elif pct >= 80:
        title = "Approaching Monthly Budget"
        msg = f"You have used {pct:.1f}% of your ৳{cap:,.0f} {fin['month_year']} budget (৳{fin['remaining_budget']:,.0f} remaining)."
    else:
        return None

    dup = fetch_one(
        """
        SELECT notification_id FROM notifications
        WHERE customer_id = %s AND category = 'budget' AND title = %s AND DATE(created_at) = CURDATE()
        """,
        (customer_id, title),
    )
    if not dup:
        execute(
            """
            INSERT INTO notifications (customer_id, user_id, category, title, message)
            VALUES (%s, %s, 'budget', %s, %s)
            """,
            (customer_id, user_id, title, msg),
        )
    return {"title": title, "message": msg, "budget_used_pct": pct}


@router.get("/dashboard")
def customer_dashboard(
    month: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(require_roles("customer")),
):
    month = month or current_month_str()
    cid = user["customer_id"]
    subscriptions = fetch_all(
        """
        SELECT * FROM v_subscription_financials
        WHERE customer_id = %s
        ORDER BY month_year DESC, FIELD(status, 'active', 'pending', 'paused', 'expired', 'cancelled')
        """,
        (cid,),
    )
    active_sub = next(
        (s for s in subscriptions if s["month_year"] == month and s["status"] == "active"),
        None,
    ) or next((s for s in subscriptions if s["status"] == "active"), None)
    pending_subs = [s for s in subscriptions if s["status"] == "pending"]
    spending = compute_customer_spending(cid, month)
    cart_row = fetch_one(
        "SELECT COALESCE(SUM(quantity), 0) AS cnt FROM cart_items WHERE customer_id = %s AND status = 'in_cart'",
        (cid,),
    )

    upcoming_bookings = fetch_all(
        """
        SELECT mb.*, me.meal_slot, me.item_id, mi.item_name, mi.category, mi.calories, mi.image_url,
               r.restaurant_name, dm.modify_cutoff_time, dm.booking_cutoff_time,
               (NOW() <= dm.modify_cutoff_time) AS can_modify
        FROM meal_bookings mb
        JOIN subscriptions s ON s.subscription_id = mb.subscription_id
        JOIN menu_entries me
          ON me.restaurant_id = mb.restaurant_id AND me.menu_date = mb.menu_date AND me.entry_no = mb.entry_no
        JOIN daily_menus dm
          ON dm.restaurant_id = mb.restaurant_id AND dm.menu_date = mb.menu_date
        JOIN meal_items mi ON mi.item_id = me.item_id
        JOIN restaurants r ON r.restaurant_id = mb.restaurant_id
        WHERE s.customer_id = %s
          AND s.status = 'active'
          AND mb.status IN ('booked', 'modified')
          AND mb.menu_date >= CURDATE()
        ORDER BY mb.menu_date, FIELD(me.meal_slot, 'Breakfast', 'Lunch', 'Dinner', 'Snacks')
        LIMIT 8
        """,
        (cid,),
    )

    counts = fetch_one(
        """
        SELECT
            SUM(CASE WHEN mb.status IN ('booked', 'modified') THEN mb.quantity ELSE 0 END) AS upcoming_count,
            SUM(CASE WHEN mb.status = 'delivered' THEN mb.quantity ELSE 0 END) AS delivered_count,
            SUM(CASE WHEN mb.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_count,
            SUM(CASE WHEN mb.status = 'missed' THEN 1 ELSE 0 END) AS missed_count
        FROM meal_bookings mb
        JOIN subscriptions s ON s.subscription_id = mb.subscription_id
        WHERE s.customer_id = %s AND DATE_FORMAT(mb.menu_date, '%%Y-%%m') = %s
        """,
        (cid, month),
    )

    notifications = fetch_all(
        """
        SELECT * FROM notifications
        WHERE customer_id = %s OR user_id = %s
        ORDER BY is_read ASC, created_at DESC
        LIMIT 12
        """,
        (cid, user["user_id"]),
    )

    unread_count = sum(1 for n in notifications if not n["is_read"])

    return {
        "month": month,
        "today": today_str(),
        "active_subscription": active_sub,
        "pending_subscriptions": pending_subs,
        "subscriptions": subscriptions,
        "spending": spending,
        "cart_count": int((cart_row or {}).get("cnt") or 0),
        "counts": counts,
        "upcoming_bookings": upcoming_bookings,
        "notifications": notifications,
        "unread_count": unread_count,
    }


@router.get("/subscriptions")
def list_my_subscriptions(user: dict = Depends(require_roles("customer"))):
    rows = fetch_all(
        """
        SELECT * FROM v_subscription_financials
        WHERE customer_id = %s
        ORDER BY month_year DESC, subscription_id DESC
        """,
        (user["customer_id"],),
    )
    return {"subscriptions": rows}


@router.post("/subscriptions")
def create_subscription(
    payload: SubscribeRequest,
    user: dict = Depends(require_roles("customer")),
):
    cid = user["customer_id"]
    plan = fetch_one(
        "SELECT * FROM meal_plans WHERE plan_id = %s AND is_active = 1",
        (payload.plan_id,),
    )
    if not plan:
        raise HTTPException(status_code=404, detail="Meal plan not found or inactive.")

    # Business rule #3: no duplicate active/pending subscription for same customer, plan, month
    dup = fetch_one(
        """
        SELECT subscription_id, status FROM subscriptions
        WHERE customer_id = %s AND plan_id = %s AND month_year = %s AND status IN ('active', 'pending')
        """,
        (cid, payload.plan_id, payload.month_year),
    )
    if dup:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"You already have a {dup['status']} subscription to '{plan['plan_name']}' for {payload.month_year}.",
        )

    try:
        sub_id = execute(
            """
            INSERT INTO subscriptions (customer_id, plan_id, status, month_year, monthly_budget, carried_fwd_credit, preferred_schedule)
            VALUES (%s, %s, 'pending', %s, %s, 0.00, %s)
            """,
            (cid, payload.plan_id, payload.month_year, payload.monthly_budget, payload.preferred_schedule),
        )
    except IntegrityError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate subscription for this plan and month is not allowed.",
        )

    execute(
        """
        INSERT INTO notifications (customer_id, user_id, category, title, message)
        VALUES (%s, %s, 'payment', 'Meal Plan Added — Awaiting Payment', %s)
        """,
        (
            cid,
            user["user_id"],
            f"Selected {plan['plan_name']} for {payload.month_year} (৳{float(plan['monthly_price']):,.0f}). Complete payment to activate.",
        ),
    )
    sub = fetch_one("SELECT * FROM v_subscription_financials WHERE subscription_id = %s", (sub_id,))
    return {"message": "Meal plan added with Pending status. Please complete payment to activate.", "subscription": sub}


@router.delete("/subscriptions/{subscription_id}")
def delete_pending_subscription(
    subscription_id: int,
    user: dict = Depends(require_roles("customer")),
):
    cid = user["customer_id"]
    sub = fetch_one(
        "SELECT subscription_id, status FROM subscriptions WHERE subscription_id = %s AND customer_id = %s",
        (subscription_id, cid),
    )
    if not sub:
        raise HTTPException(status_code=404, detail="Meal plan subscription not found.")
    if sub["status"] != "pending":
        raise HTTPException(
            status_code=400,
            detail="Only pending (unpaid) meal plans can be deleted. Paid/active subscriptions cannot be removed.",
        )
    paid_txn = fetch_one(
        """
        SELECT transaction_id FROM payment_transactions
        WHERE subscription_id = %s AND payment_status = 'paid'
        """,
        (subscription_id,),
    )
    if paid_txn:
        raise HTTPException(status_code=400, detail="Cannot delete a meal plan with a confirmed payment.")
    execute("DELETE FROM subscriptions WHERE subscription_id = %s AND customer_id = %s AND status = 'pending'", (subscription_id, cid))
    return {"message": "Pending meal plan removed."}


@router.put("/subscriptions/{subscription_id}/budget")
def update_budget(
    subscription_id: int,
    payload: BudgetUpdateRequest,
    user: dict = Depends(require_roles("customer")),
):
    sub = fetch_one(
        "SELECT * FROM subscriptions WHERE subscription_id = %s AND customer_id = %s",
        (subscription_id, user["customer_id"]),
    )
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription not found.")

    execute(
        """
        UPDATE subscriptions
        SET monthly_budget = %s, preferred_schedule = COALESCE(%s, preferred_schedule)
        WHERE subscription_id = %s
        """,
        (payload.monthly_budget, payload.preferred_schedule, subscription_id),
    )
    alert = maybe_create_budget_notification(user["customer_id"], user["user_id"], subscription_id)
    updated = fetch_one("SELECT * FROM v_subscription_financials WHERE subscription_id = %s", (subscription_id,))
    return {"message": "Monthly budget updated.", "subscription": updated, "budget_alert": alert}


@router.get("/calendar")
def customer_calendar(
    month: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    restaurant_id: Optional[int] = None,
    user: dict = Depends(require_roles("customer")),
):
    month = month or current_month_str()
    cid = user["customer_id"]
    params: list = [month]
    rest_filter = ""
    if restaurant_id:
        rest_filter = "AND dm.restaurant_id = %s"
        params.append(restaurant_id)

    menu_entries = fetch_all(
        f"""
        SELECT dm.restaurant_id, r.restaurant_name, dm.menu_date,
               dm.modify_cutoff_time, dm.booking_cutoff_time, dm.notes AS menu_notes,
               me.entry_no, me.item_id, me.meal_slot, me.available_qty, me.price_on_day,
               mi.item_name, mi.category, mi.description, mi.calories, mi.image_url,
               mi.highlight_1, mi.highlight_2, mi.highlight_3,
               GROUP_CONCAT(DISTINCT a.name ORDER BY a.name SEPARATOR ', ') AS allergens,
               COALESCE(bk.booked_qty, 0) AS total_booked_qty,
               GREATEST(me.available_qty - COALESCE(bk.booked_qty, 0), 0) AS remaining_qty,
               (NOW() <= dm.booking_cutoff_time) AS can_book,
               (NOW() <= dm.modify_cutoff_time) AS can_modify
        FROM daily_menus dm
        JOIN restaurants r ON r.restaurant_id = dm.restaurant_id
        JOIN menu_entries me
          ON me.restaurant_id = dm.restaurant_id AND me.menu_date = dm.menu_date
        JOIN meal_items mi ON mi.item_id = me.item_id
        LEFT JOIN meal_item_allergens mia ON mia.item_id = mi.item_id
        LEFT JOIN allergens a ON a.allergen_id = mia.allergen_id
        LEFT JOIN (
            SELECT restaurant_id, menu_date, entry_no, SUM(quantity) AS booked_qty
            FROM meal_bookings
            WHERE status <> 'cancelled'
            GROUP BY restaurant_id, menu_date, entry_no
        ) bk
          ON bk.restaurant_id = me.restaurant_id
         AND bk.menu_date = me.menu_date
         AND bk.entry_no = me.entry_no
        WHERE DATE_FORMAT(dm.menu_date, '%%Y-%%m') = %s {rest_filter}
        GROUP BY dm.restaurant_id, dm.menu_date, me.entry_no
        ORDER BY dm.menu_date, FIELD(me.meal_slot, 'Breakfast', 'Lunch', 'Dinner', 'Snacks'), me.entry_no
        """,
        params,
    )

    for entry in menu_entries:
        entry["conflict_info"] = check_item_conflicts_for_customer(cid, entry["item_id"])

    my_bookings = fetch_all(
        """
        SELECT mb.*, me.meal_slot, me.item_id, mi.item_name, mi.category, mi.calories, mi.image_url,
               r.restaurant_name, dm.modify_cutoff_time, dm.booking_cutoff_time,
               (NOW() <= dm.modify_cutoff_time) AS can_modify,
               dr.record_id, dr.confirmation_status, dr.qty_received, dr.actual_cost, dr.delivered_date,
               f.feedback_id, f.rating AS feedback_rating
        FROM meal_bookings mb
        JOIN subscriptions s ON s.subscription_id = mb.subscription_id
        JOIN menu_entries me
          ON me.restaurant_id = mb.restaurant_id AND me.menu_date = mb.menu_date AND me.entry_no = mb.entry_no
        JOIN daily_menus dm
          ON dm.restaurant_id = mb.restaurant_id AND dm.menu_date = mb.menu_date
        JOIN meal_items mi ON mi.item_id = me.item_id
        JOIN restaurants r ON r.restaurant_id = mb.restaurant_id
        LEFT JOIN delivery_records dr
          ON dr.restaurant_id = mb.restaurant_id
         AND dr.menu_date = mb.menu_date
         AND dr.entry_no = mb.entry_no
         AND dr.booking_no = mb.booking_no
        LEFT JOIN feedback f ON f.record_id = dr.record_id
        WHERE s.customer_id = %s AND DATE_FORMAT(mb.menu_date, '%%Y-%%m') = %s
        ORDER BY mb.menu_date DESC, FIELD(me.meal_slot, 'Breakfast', 'Lunch', 'Dinner', 'Snacks'), mb.booking_no
        """,
        (cid, month),
    )

    cart_items = fetch_all(
        """
        SELECT ci.*, mi.item_name, mi.category, mi.image_url, r.restaurant_name
        FROM cart_items ci
        JOIN meal_items mi ON mi.item_id = ci.item_id
        JOIN restaurants r ON r.restaurant_id = ci.restaurant_id
        WHERE ci.customer_id = %s
          AND ci.status IN ('in_cart', 'paid')
          AND DATE_FORMAT(ci.selected_date, '%%Y-%%m') = %s
        ORDER BY ci.selected_date, ci.cart_item_id
        """,
        (cid, month),
    )

    return {"month": month, "today": today_str(), "menu_entries": menu_entries, "bookings": my_bookings, "cart_items": cart_items}


@router.get("/bookings")
def list_my_bookings(
    month: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(require_roles("customer")),
):
    cid = user["customer_id"]
    params: list = [cid]
    extra = ""
    if month:
        extra = "AND DATE_FORMAT(mb.menu_date, '%%Y-%%m') = %s"
        params.append(month)
    rows = fetch_all(
        f"""
        SELECT mb.*, me.meal_slot, me.item_id, mi.item_name, mi.category, mi.image_url, mi.calories,
               r.restaurant_name, dm.modify_cutoff_time,
               (NOW() <= dm.modify_cutoff_time) AS can_modify,
               dr.record_id, dr.confirmation_status, dr.qty_received, dr.actual_cost, dr.delivered_date,
               f.feedback_id
        FROM meal_bookings mb
        JOIN subscriptions s ON s.subscription_id = mb.subscription_id
        JOIN menu_entries me
          ON me.restaurant_id = mb.restaurant_id AND me.menu_date = mb.menu_date AND me.entry_no = mb.entry_no
        JOIN daily_menus dm
          ON dm.restaurant_id = mb.restaurant_id AND dm.menu_date = mb.menu_date
        JOIN meal_items mi ON mi.item_id = me.item_id
        JOIN restaurants r ON r.restaurant_id = mb.restaurant_id
        LEFT JOIN delivery_records dr
          ON dr.restaurant_id = mb.restaurant_id
         AND dr.menu_date = mb.menu_date
         AND dr.entry_no = mb.entry_no
         AND dr.booking_no = mb.booking_no
        LEFT JOIN feedback f ON f.record_id = dr.record_id
        WHERE s.customer_id = %s {extra}
        ORDER BY mb.menu_date DESC, mb.booking_no DESC
        """,
        params,
    )
    return {"bookings": rows}


@router.post("/bookings")
def create_booking(
    payload: BookingCreateRequest,
    user: dict = Depends(require_roles("customer")),
):
    if payload.menu_date < today_str():
        raise HTTPException(status_code=400, detail="Past dates cannot be selected for meal booking.")
    cid = user["customer_id"]
    with db_cursor(commit=True) as cur:
        # Verify subscription belongs to customer and is active
        cur.execute(
            """
            SELECT s.*, mp.meals_per_month, mp.restaurant_id AS plan_restaurant_id, mp.plan_name
            FROM subscriptions s
            JOIN meal_plans mp ON mp.plan_id = s.plan_id
            WHERE s.subscription_id = %s AND s.customer_id = %s
            FOR UPDATE
            """,
            (payload.subscription_id, cid),
        )
        sub = cur.fetchone()
        if not sub or sub["status"] != "active":
            raise HTTPException(status_code=400, detail="An active subscription is required to book meals.")

        # Fetch daily menu + entry + cutoff
        cur.execute(
            """
            SELECT me.*, dm.booking_cutoff_time, dm.modify_cutoff_time,
                   mi.item_name, mi.availability_status
            FROM menu_entries me
            JOIN daily_menus dm
              ON dm.restaurant_id = me.restaurant_id AND dm.menu_date = me.menu_date
            JOIN meal_items mi ON mi.item_id = me.item_id
            WHERE me.restaurant_id = %s AND me.menu_date = %s AND me.entry_no = %s
            FOR UPDATE
            """,
            (payload.restaurant_id, payload.menu_date, payload.entry_no),
        )
        entry = cur.fetchone()
        if not entry:
            raise HTTPException(status_code=404, detail="Menu entry not found.")

        # Business rule #1: enforce booking cutoff time
        if datetime.now() > entry["booking_cutoff_time"]:
            raise HTTPException(
                status_code=400,
                detail=f"Booking cutoff time ({entry['booking_cutoff_time']}) has passed for {payload.menu_date}.",
            )

        # Business rule #2: available quantity check
        cur.execute(
            """
            SELECT COALESCE(SUM(quantity), 0) AS already_booked
            FROM meal_bookings
            WHERE restaurant_id = %s AND menu_date = %s AND entry_no = %s AND status <> 'cancelled'
            """,
            (payload.restaurant_id, payload.menu_date, payload.entry_no),
        )
        already_booked = int(cur.fetchone()["already_booked"])
        remaining_qty = int(entry["available_qty"]) - already_booked
        if payload.quantity > remaining_qty:
            raise HTTPException(
                status_code=400,
                detail=f"Only {remaining_qty} portion(s) remaining for {entry['item_name']} on {payload.menu_date}.",
            )

        # Business rule #5: enforce monthly meal limit
        cur.execute(
            """
            SELECT COALESCE(SUM(quantity), 0) AS used_meals
            FROM meal_bookings
            WHERE subscription_id = %s AND status <> 'cancelled'
            """,
            (payload.subscription_id,),
        )
        used_meals = int(cur.fetchone()["used_meals"])
        if used_meals + payload.quantity > int(sub["meals_per_month"]):
            raise HTTPException(
                status_code=400,
                detail=f"Monthly plan limit ({sub['meals_per_month']} meals) would be exceeded. Used: {used_meals}.",
            )

        # Check allergen & diet conflicts
        conflicts = check_item_conflicts_for_customer(cid, entry["item_id"])
        if conflicts["has_conflict"] and not payload.allergen_acknowledged:
            raise HTTPException(
                status_code=409,
                detail={
                    "message": "Allergen or dietary restriction conflict detected. Please acknowledge before booking.",
                    "conflicts": conflicts,
                },
            )

        # Sequential booking_no within weak entity scope
        cur.execute(
            """
            SELECT COALESCE(MAX(booking_no), 0) + 1 AS next_no
            FROM meal_bookings
            WHERE restaurant_id = %s AND menu_date = %s AND entry_no = %s
            """,
            (payload.restaurant_id, payload.menu_date, payload.entry_no),
        )
        next_booking_no = int(cur.fetchone()["next_no"])
        meal_cost = round(float(entry["price_on_day"]) * payload.quantity, 2)

        cur.execute(
            """
            INSERT INTO meal_bookings (
                restaurant_id, menu_date, entry_no, booking_no, subscription_id,
                meal_cost, status, booking_date, quantity, portion_size, special_request, allergen_acknowledged
            ) VALUES (%s, %s, %s, %s, %s, %s, 'booked', NOW(), %s, %s, %s, %s)
            """,
            (
                payload.restaurant_id,
                payload.menu_date,
                payload.entry_no,
                next_booking_no,
                payload.subscription_id,
                meal_cost,
                payload.quantity,
                payload.portion_size,
                payload.special_request,
                1 if payload.allergen_acknowledged else 0,
            ),
        )

    budget_alert = maybe_create_budget_notification(cid, user["user_id"], payload.subscription_id)
    return {
        "message": f"Booked {payload.quantity}× {entry['item_name']} for {payload.menu_date}.",
        "booking_key": {
            "restaurant_id": payload.restaurant_id,
            "menu_date": payload.menu_date,
            "entry_no": payload.entry_no,
            "booking_no": next_booking_no,
        },
        "meal_cost": meal_cost,
        "budget_alert": budget_alert,
        "conflicts": conflicts,
    }


@router.put("/bookings/{restaurant_id}/{menu_date}/{entry_no}/{booking_no}")
def modify_booking(
    restaurant_id: int,
    menu_date: str,
    entry_no: int,
    booking_no: int,
    payload: BookingModifyRequest,
    user: dict = Depends(require_roles("customer")),
):
    cid = user["customer_id"]
    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            SELECT mb.*, s.customer_id, mp.meals_per_month, dm.modify_cutoff_time,
                   me.available_qty, me.price_on_day
            FROM meal_bookings mb
            JOIN subscriptions s ON s.subscription_id = mb.subscription_id
            JOIN meal_plans mp ON mp.plan_id = s.plan_id
            JOIN daily_menus dm ON dm.restaurant_id = mb.restaurant_id AND dm.menu_date = mb.menu_date
            JOIN menu_entries me
              ON me.restaurant_id = mb.restaurant_id AND me.menu_date = mb.menu_date AND me.entry_no = mb.entry_no
            WHERE mb.restaurant_id = %s AND mb.menu_date = %s AND mb.entry_no = %s AND mb.booking_no = %s
            FOR UPDATE
            """,
            (restaurant_id, menu_date, entry_no, booking_no),
        )
        bk = cur.fetchone()
        if not bk or bk["customer_id"] != cid:
            raise HTTPException(status_code=404, detail="Booking not found.")
        if bk["status"] in ("cancelled", "delivered", "missed"):
            raise HTTPException(status_code=400, detail=f"Cannot modify a {bk['status']} booking.")
        if datetime.now() > bk["modify_cutoff_time"]:
            raise HTTPException(
                status_code=400,
                detail=f"Modification cutoff time ({bk['modify_cutoff_time']}) has passed.",
            )

        # Check available qty excluding this booking's old qty
        cur.execute(
            """
            SELECT COALESCE(SUM(quantity), 0) AS other_booked
            FROM meal_bookings
            WHERE restaurant_id = %s AND menu_date = %s AND entry_no = %s
              AND status <> 'cancelled' AND booking_no <> %s
            """,
            (restaurant_id, menu_date, entry_no, booking_no),
        )
        other_booked = int(cur.fetchone()["other_booked"])
        if other_booked + payload.quantity > int(bk["available_qty"]):
            raise HTTPException(status_code=400, detail="Requested quantity exceeds remaining availability.")

        # Check monthly limit
        cur.execute(
            """
            SELECT COALESCE(SUM(quantity), 0) AS other_sub_meals
            FROM meal_bookings
            WHERE subscription_id = %s AND status <> 'cancelled'
              AND NOT (restaurant_id = %s AND menu_date = %s AND entry_no = %s AND booking_no = %s)
            """,
            (bk["subscription_id"], restaurant_id, menu_date, entry_no, booking_no),
        )
        other_sub_meals = int(cur.fetchone()["other_sub_meals"])
        if other_sub_meals + payload.quantity > int(bk["meals_per_month"]):
            raise HTTPException(status_code=400, detail="Monthly plan meal limit would be exceeded.")

        new_cost = round(float(bk["price_on_day"]) * payload.quantity, 2)
        cur.execute(
            """
            UPDATE meal_bookings
            SET quantity = %s, meal_cost = %s, portion_size = %s, special_request = %s,
                status = 'modified', modification_time = NOW()
            WHERE restaurant_id = %s AND menu_date = %s AND entry_no = %s AND booking_no = %s
            """,
            (payload.quantity, new_cost, payload.portion_size, payload.special_request,
             restaurant_id, menu_date, entry_no, booking_no),
        )
    return {"message": "Booking updated successfully.", "meal_cost": new_cost}


@router.delete("/bookings/{restaurant_id}/{menu_date}/{entry_no}/{booking_no}")
def cancel_booking(
    restaurant_id: int,
    menu_date: str,
    entry_no: int,
    booking_no: int,
    user: dict = Depends(require_roles("customer")),
):
    cid = user["customer_id"]
    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            SELECT mb.*, s.customer_id, dm.modify_cutoff_time
            FROM meal_bookings mb
            JOIN subscriptions s ON s.subscription_id = mb.subscription_id
            JOIN daily_menus dm ON dm.restaurant_id = mb.restaurant_id AND dm.menu_date = mb.menu_date
            WHERE mb.restaurant_id = %s AND mb.menu_date = %s AND mb.entry_no = %s AND mb.booking_no = %s
            FOR UPDATE
            """,
            (restaurant_id, menu_date, entry_no, booking_no),
        )
        bk = cur.fetchone()
        if not bk or bk["customer_id"] != cid:
            raise HTTPException(status_code=404, detail="Booking not found.")
        if bk["status"] in ("cancelled", "delivered", "missed"):
            raise HTTPException(status_code=400, detail=f"Booking is already {bk['status']}.")
        if bk.get("customer_delivery_status") == "delivered":
            raise HTTPException(status_code=400, detail="Cannot cancel a meal that has already been delivered.")
        if datetime.now() > bk["modify_cutoff_time"]:
            raise HTTPException(
                status_code=400,
                detail=f"Cancellation cutoff ({bk['modify_cutoff_time']}) has passed.",
            )
        cur.execute(
            """
            UPDATE meal_bookings
            SET status = 'cancelled', modification_time = NOW()
            WHERE restaurant_id = %s AND menu_date = %s AND entry_no = %s AND booking_no = %s
            """,
            (restaurant_id, menu_date, entry_no, booking_no),
        )
    return {"message": "Meal booking cancelled. You will not be charged."}


@router.get("/budget")
def budget_overview(
    month: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(require_roles("customer")),
):
    month = month or current_month_str()
    cid = user["customer_id"]
    subs = fetch_all(
        """
        SELECT * FROM v_subscription_financials
        WHERE customer_id = %s AND month_year = %s
        ORDER BY FIELD(status, 'active', 'pending', 'paused', 'expired', 'cancelled')
        """,
        (cid, month),
    )
    spending = compute_customer_spending(cid, month)
    meal_plan_transactions = fetch_all(
        """
        SELECT pt.*, mp.plan_name, r.restaurant_name
        FROM payment_transactions pt
        LEFT JOIN subscriptions s ON s.subscription_id = pt.subscription_id
        LEFT JOIN meal_plans mp ON mp.plan_id = s.plan_id
        LEFT JOIN restaurants r ON r.restaurant_id = pt.restaurant_id
        WHERE pt.customer_id = %s AND pt.billing_month = %s AND pt.transaction_type = 'meal_plan'
        ORDER BY pt.created_at DESC
        """,
        (cid, month),
    )
    cart_transactions = fetch_all(
        """
        SELECT pt.*, r.restaurant_name
        FROM payment_transactions pt
        LEFT JOIN restaurants r ON r.restaurant_id = pt.restaurant_id
        WHERE pt.customer_id = %s AND pt.billing_month = %s AND pt.transaction_type = 'cart'
        ORDER BY pt.created_at DESC
        """,
        (cid, month),
    )
    legacy_payments = fetch_all(
        """
        SELECT p.*, i.billing_month, mp.plan_name, r.restaurant_name
        FROM payments p
        JOIN invoices i ON i.invoice_id = p.invoice_id
        JOIN subscriptions s ON s.subscription_id = i.subscription_id
        JOIN meal_plans mp ON mp.plan_id = s.plan_id
        JOIN restaurants r ON r.restaurant_id = mp.restaurant_id
        WHERE s.customer_id = %s AND i.billing_month = %s
        ORDER BY p.payment_date DESC
        """,
        (cid, month),
    )
    daily_expenses = fetch_all(
        """
        SELECT mb.menu_date,
               SUM(dr.qty_received) AS meals_count,
               SUM(dr.actual_cost) AS day_cost
        FROM delivery_records dr
        JOIN meal_bookings mb
          ON mb.restaurant_id = dr.restaurant_id AND mb.menu_date = dr.menu_date
         AND mb.entry_no = dr.entry_no AND mb.booking_no = dr.booking_no
        JOIN subscriptions s ON s.subscription_id = mb.subscription_id
        WHERE s.customer_id = %s
          AND DATE_FORMAT(mb.menu_date, '%%Y-%%m') = %s
          AND dr.confirmation_status IN ('delivered', 'collected', 'partial')
        GROUP BY mb.menu_date
        ORDER BY mb.menu_date
        """,
        (cid, month),
    )
    weekly_expenses = fetch_all(
        """
        SELECT CONCAT('Week ', WEEK(mb.menu_date, 1) - WEEK(DATE_SUB(mb.menu_date, INTERVAL DAYOFMONTH(mb.menu_date)-1 DAY), 1) + 1) AS week_label,
               SUM(dr.qty_received) AS meals_count,
               SUM(dr.actual_cost) AS week_cost
        FROM delivery_records dr
        JOIN meal_bookings mb
          ON mb.restaurant_id = dr.restaurant_id AND mb.menu_date = dr.menu_date
         AND mb.entry_no = dr.entry_no AND mb.booking_no = dr.booking_no
        JOIN subscriptions s ON s.subscription_id = mb.subscription_id
        WHERE s.customer_id = %s
          AND DATE_FORMAT(mb.menu_date, '%%Y-%%m') = %s
          AND dr.confirmation_status IN ('delivered', 'collected', 'partial')
        GROUP BY week_label
        ORDER BY week_label
        """,
        (cid, month),
    )
    return {
        "month": month,
        "subscriptions": subs,
        "spending": spending,
        "meal_plan_transactions": meal_plan_transactions,
        "cart_transactions": cart_transactions,
        "legacy_payments": legacy_payments,
        "daily_expenses": daily_expenses,
        "weekly_expenses": weekly_expenses,
    }


@router.get("/consumption")
def consumption_records(
    month: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(require_roles("customer")),
):
    month = month or current_month_str()
    cid = user["customer_id"]
    # Active (paid) meal plan bookings for the month — pending meal plans MUST NOT appear
    booking_records = fetch_all(
        """
        SELECT 'booking' AS source_type,
               mb.restaurant_id, mb.menu_date, mb.entry_no, mb.booking_no,
               mb.quantity AS qty_received, mb.meal_cost AS actual_cost,
               mb.status AS booking_status, mb.portion_size,
               mb.customer_delivery_status, mb.delivered_marked_at,
               mb.consumption_status, mb.consumed_at,
               me.meal_slot, me.price_on_day,
               mi.item_id, mi.item_name, mi.category, mi.calories, mi.protein_g, mi.carbs_g, mi.image_url,
               r.restaurant_name, mp.plan_name,
               dr.record_id, dr.delivered_date, dr.confirmation_status,
               f.feedback_id, f.rating, f.taste_rating, f.freshness_rating, f.portion_rating,
               f.complaint_type, f.comment, f.restaurant_response, f.responded_at
        FROM meal_bookings mb
        JOIN subscriptions s ON s.subscription_id = mb.subscription_id
        JOIN meal_plans mp ON mp.plan_id = s.plan_id
        JOIN menu_entries me
          ON me.restaurant_id = mb.restaurant_id AND me.menu_date = mb.menu_date AND me.entry_no = mb.entry_no
        JOIN meal_items mi ON mi.item_id = me.item_id
        JOIN restaurants r ON r.restaurant_id = mb.restaurant_id
        LEFT JOIN delivery_records dr
          ON dr.restaurant_id = mb.restaurant_id AND dr.menu_date = mb.menu_date
         AND dr.entry_no = mb.entry_no AND dr.booking_no = mb.booking_no
        LEFT JOIN feedback f ON f.record_id = dr.record_id
        WHERE s.customer_id = %s
          AND s.status = 'active'
          AND mb.status <> 'cancelled'
          AND DATE_FORMAT(mb.menu_date, '%%Y-%%m') = %s
        ORDER BY mb.menu_date DESC, FIELD(me.meal_slot, 'Breakfast', 'Lunch', 'Dinner', 'Snacks')
        """,
        (cid, month),
    )

    # Also include paid individual Cart items scheduled in this month (synchronized from Cart/Payment)
    cart_records = fetch_all(
        """
        SELECT 'cart' AS source_type,
               ci.cart_item_id, ci.restaurant_id, ci.selected_date AS menu_date,
               ci.quantity AS qty_received, ROUND(ci.unit_price * ci.quantity, 2) AS actual_cost,
               ci.customer_delivery_status, ci.delivered_marked_at,
               ci.consumption_status, ci.consumed_at,
               'Cart Item' AS meal_slot, ci.unit_price AS price_on_day,
               mi.item_id, mi.item_name, mi.category, ci.calories, mi.image_url,
               r.restaurant_name, pt.invoice_no
        FROM cart_items ci
        JOIN meal_items mi ON mi.item_id = ci.item_id
        JOIN restaurants r ON r.restaurant_id = ci.restaurant_id
        LEFT JOIN payment_transactions pt ON pt.transaction_id = ci.transaction_id
        WHERE ci.customer_id = %s
          AND ci.status = 'paid'
          AND DATE_FORMAT(ci.selected_date, '%%Y-%%m') = %s
        ORDER BY ci.selected_date DESC, ci.cart_item_id DESC
        """,
        (cid, month),
    )

    all_records = booking_records + cart_records
    all_records.sort(key=lambda r: (r["menu_date"] or "", r.get("source_type") or ""), reverse=True)

    total_meals = sum(int(r["qty_received"] or 0) for r in all_records)
    delivered_count = sum(int(r["qty_received"] or 0) for r in all_records if r.get("customer_delivery_status") == "delivered")
    consumed_count = sum(int(r["qty_received"] or 0) for r in all_records if r.get("consumption_status") == "consumed")
    total_cost = round(sum(float(r["actual_cost"] or 0) for r in all_records), 2)
    # CRITICAL: Total calories ONLY counts meals marked 'consumed' (prevents delivered-but-unconsumed & duplicate counting)
    total_calories = sum(
        int(r["calories"] or 0) * int(r["qty_received"] or 0)
        for r in all_records
        if r.get("consumption_status") == "consumed"
    )

    summary = {
        "total_meals": total_meals,
        "delivered_count": delivered_count,
        "consumed_count": consumed_count,
        "total_cost": total_cost,
        "total_calories": total_calories,
        "avg_meal_cost": round(total_cost / max(total_meals, 1), 2) if all_records else 0.0,
    }
    return {"month": month, "summary": summary, "records": all_records}


@router.post("/consumption/booking/{restaurant_id}/{menu_date}/{entry_no}/{booking_no}/delivery")
def update_booking_delivery_status(
    restaurant_id: int,
    menu_date: str,
    entry_no: int,
    booking_no: int,
    payload: CustomerDeliveryUpdateRequest,
    user: dict = Depends(require_roles("customer")),
):
    cid = user["customer_id"]
    row = fetch_one(
        """
        SELECT mb.restaurant_id, s.customer_id, s.status AS sub_status, mb.status AS booking_status
        FROM meal_bookings mb
        JOIN subscriptions s ON s.subscription_id = mb.subscription_id
        WHERE mb.restaurant_id = %s AND mb.menu_date = %s AND mb.entry_no = %s AND mb.booking_no = %s
        """,
        (restaurant_id, menu_date, entry_no, booking_no),
    )
    if not row or row["customer_id"] != cid:
        raise HTTPException(status_code=404, detail="Meal booking not found.")
    if row["sub_status"] != "active":
        raise HTTPException(status_code=400, detail="Only meals from active (paid) plans can be updated.")
    if row["booking_status"] == "cancelled":
        raise HTTPException(status_code=400, detail="Cancelled meals cannot be marked delivered.")

    if payload.status == "delivered":
        execute(
            """
            UPDATE meal_bookings
            SET customer_delivery_status = 'delivered',
                delivered_marked_at = COALESCE(delivered_marked_at, NOW())
            WHERE restaurant_id = %s AND menu_date = %s AND entry_no = %s AND booking_no = %s
            """,
            (restaurant_id, menu_date, entry_no, booking_no),
        )
    else:
        execute(
            """
            UPDATE meal_bookings
            SET customer_delivery_status = 'pending',
                delivered_marked_at = NULL
            WHERE restaurant_id = %s AND menu_date = %s AND entry_no = %s AND booking_no = %s
            """,
            (restaurant_id, menu_date, entry_no, booking_no),
        )
    return {"message": f"Delivery status updated to '{payload.status}'.", "customer_delivery_status": payload.status}


@router.post("/consumption/booking/{restaurant_id}/{menu_date}/{entry_no}/{booking_no}/consumed")
def update_booking_consumption_status(
    restaurant_id: int,
    menu_date: str,
    entry_no: int,
    booking_no: int,
    payload: ConsumptionStatusUpdateRequest,
    user: dict = Depends(require_roles("customer")),
):
    cid = user["customer_id"]
    row = fetch_one(
        """
        SELECT mb.restaurant_id, mb.consumption_status, s.customer_id, s.status AS sub_status, mb.status AS booking_status
        FROM meal_bookings mb
        JOIN subscriptions s ON s.subscription_id = mb.subscription_id
        WHERE mb.restaurant_id = %s AND mb.menu_date = %s AND mb.entry_no = %s AND mb.booking_no = %s
        """,
        (restaurant_id, menu_date, entry_no, booking_no),
    )
    if not row or row["customer_id"] != cid:
        raise HTTPException(status_code=404, detail="Meal booking not found.")
    if row["sub_status"] != "active":
        raise HTTPException(status_code=400, detail="Only meals from active (paid) plans can be tracked.")
    if row["booking_status"] == "cancelled":
        raise HTTPException(status_code=400, detail="Cancelled meals cannot be marked consumed.")

    # Idempotent update — calories are derived from DB rows where consumption_status='consumed'
    if payload.status == "consumed":
        execute(
            """
            UPDATE meal_bookings
            SET consumption_status = 'consumed',
                consumed_at = COALESCE(consumed_at, NOW())
            WHERE restaurant_id = %s AND menu_date = %s AND entry_no = %s AND booking_no = %s
            """,
            (restaurant_id, menu_date, entry_no, booking_no),
        )
    else:
        execute(
            """
            UPDATE meal_bookings
            SET consumption_status = 'unconsumed',
                consumed_at = NULL
            WHERE restaurant_id = %s AND menu_date = %s AND entry_no = %s AND booking_no = %s
            """,
            (restaurant_id, menu_date, entry_no, booking_no),
        )
    return {"message": f"Consumption status updated to '{payload.status}'.", "consumption_status": payload.status}


@router.post("/consumption/cart/{cart_item_id}/delivery")
def update_cart_item_delivery_status(
    cart_item_id: int,
    payload: CustomerDeliveryUpdateRequest,
    user: dict = Depends(require_roles("customer")),
):
    cid = user["customer_id"]
    row = fetch_one(
        "SELECT cart_item_id FROM cart_items WHERE cart_item_id = %s AND customer_id = %s AND status = 'paid'",
        (cart_item_id, cid),
    )
    if not row:
        raise HTTPException(status_code=404, detail="Paid cart item not found.")
    if payload.status == "delivered":
        execute(
            "UPDATE cart_items SET customer_delivery_status = 'delivered', delivered_marked_at = COALESCE(delivered_marked_at, NOW()) WHERE cart_item_id = %s",
            (cart_item_id,),
        )
    else:
        execute(
            "UPDATE cart_items SET customer_delivery_status = 'pending', delivered_marked_at = NULL WHERE cart_item_id = %s",
            (cart_item_id,),
        )
    return {"message": f"Delivery status updated to '{payload.status}'.", "customer_delivery_status": payload.status}


@router.post("/consumption/cart/{cart_item_id}/consumed")
def update_cart_item_consumption_status(
    cart_item_id: int,
    payload: ConsumptionStatusUpdateRequest,
    user: dict = Depends(require_roles("customer")),
):
    cid = user["customer_id"]
    row = fetch_one(
        "SELECT cart_item_id FROM cart_items WHERE cart_item_id = %s AND customer_id = %s AND status = 'paid'",
        (cart_item_id, cid),
    )
    if not row:
        raise HTTPException(status_code=404, detail="Paid cart item not found.")
    if payload.status == "consumed":
        execute(
            "UPDATE cart_items SET consumption_status = 'consumed', consumed_at = COALESCE(consumed_at, NOW()) WHERE cart_item_id = %s",
            (cart_item_id,),
        )
    else:
        execute(
            "UPDATE cart_items SET consumption_status = 'unconsumed', consumed_at = NULL WHERE cart_item_id = %s",
            (cart_item_id,),
        )
    return {"message": f"Consumption status updated to '{payload.status}'.", "consumption_status": payload.status}


# --- Cart Endpoints (DB-persisted & date-synchronized) ---
@router.get("/cart")
def get_cart(user: dict = Depends(require_roles("customer"))):
    cid = user["customer_id"]
    items = fetch_all(
        """
        SELECT ci.*, mi.item_name, mi.category, mi.image_url, r.restaurant_name,
               ROUND(ci.unit_price * ci.quantity, 2) AS subtotal
        FROM cart_items ci
        JOIN meal_items mi ON mi.item_id = ci.item_id
        JOIN restaurants r ON r.restaurant_id = ci.restaurant_id
        WHERE ci.customer_id = %s AND ci.status = 'in_cart'
        ORDER BY ci.selected_date ASC, ci.cart_item_id ASC
        """,
        (cid,),
    )
    total = round(sum(float(i["subtotal"] or 0) for i in items), 2)
    count = sum(int(i["quantity"] or 0) for i in items)
    return {"items": items, "cart_total": total, "cart_count": count}


@router.post("/cart")
def add_to_cart(payload: CartItemAddRequest, user: dict = Depends(require_roles("customer"))):
    if payload.selected_date < today_str():
        raise HTTPException(status_code=400, detail="Past dates cannot be selected.")
    cid = user["customer_id"]
    item = fetch_one(
        "SELECT item_id, restaurant_id, item_name, price, calories FROM meal_items WHERE item_id = %s",
        (payload.item_id,),
    )
    if not item:
        raise HTTPException(status_code=404, detail="Food item not found.")

    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            SELECT cart_item_id, quantity FROM cart_items
            WHERE customer_id = %s AND item_id = %s AND selected_date = %s AND status = 'in_cart'
            """,
            (cid, payload.item_id, payload.selected_date),
        )
        existing = cur.fetchone()
        if existing:
            new_qty = int(existing["quantity"]) + payload.quantity
            cur.execute(
                "UPDATE cart_items SET quantity = %s WHERE cart_item_id = %s",
                (new_qty, existing["cart_item_id"]),
            )
            cart_item_id = existing["cart_item_id"]
        else:
            cur.execute(
                """
                INSERT INTO cart_items (customer_id, item_id, restaurant_id, selected_date, quantity, unit_price, calories, status)
                VALUES (%s, %s, %s, %s, %s, %s, %s, 'in_cart')
                """,
                (cid, item["item_id"], item["restaurant_id"], payload.selected_date, payload.quantity, item["price"], item["calories"]),
            )
            cart_item_id = cur.lastrowid

    return {"message": f"Added {payload.quantity}× {item['item_name']} to cart for {payload.selected_date}.", "cart_item_id": cart_item_id}


@router.post("/cart/sync")
def sync_cart(payload: CartSyncRequest, user: dict = Depends(require_roles("customer"))):
    cid = user["customer_id"]
    today = today_str()
    synced = 0
    with db_cursor(commit=True) as cur:
        for entry in payload.items:
            sel_date = entry.selected_date if (entry.selected_date and entry.selected_date >= today) else today
            cur.execute(
                "SELECT item_id, restaurant_id, price, calories FROM meal_items WHERE item_id = %s",
                (entry.item_id,),
            )
            item = cur.fetchone()
            if not item:
                continue
            cur.execute(
                """
                SELECT cart_item_id, quantity FROM cart_items
                WHERE customer_id = %s AND item_id = %s AND selected_date = %s AND status = 'in_cart'
                """,
                (cid, item["item_id"], sel_date),
            )
            existing = cur.fetchone()
            if existing:
                cur.execute(
                    "UPDATE cart_items SET quantity = %s WHERE cart_item_id = %s",
                    (int(existing["quantity"]) + entry.quantity, existing["cart_item_id"]),
                )
            else:
                cur.execute(
                    """
                    INSERT INTO cart_items (customer_id, item_id, restaurant_id, selected_date, quantity, unit_price, calories, status)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, 'in_cart')
                    """,
                    (cid, item["item_id"], item["restaurant_id"], sel_date, entry.quantity, item["price"], item["calories"]),
                )
            synced += 1
    return {"message": f"Synced {synced} item(s) to your cart.", "synced": synced}


@router.delete("/cart/{cart_item_id}")
def remove_cart_item(cart_item_id: int, user: dict = Depends(require_roles("customer"))):
    cid = user["customer_id"]
    row = fetch_one(
        "SELECT cart_item_id, status FROM cart_items WHERE cart_item_id = %s AND customer_id = %s",
        (cart_item_id, cid),
    )
    if not row:
        raise HTTPException(status_code=404, detail="Cart item not found.")
    if row["status"] != "in_cart":
        raise HTTPException(status_code=400, detail="Paid items cannot be deleted.")
    execute("DELETE FROM cart_items WHERE cart_item_id = %s AND customer_id = %s AND status = 'in_cart'", (cart_item_id, cid))
    return {"message": "Item removed from cart."}


@router.get("/invoices")
def list_my_invoices(
    month: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    user: dict = Depends(require_roles("customer")),
):
    month = month or current_month_str()
    cid = user["customer_id"]
    invoices = fetch_all(
        """
        SELECT * FROM v_invoice_balances
        WHERE customer_id = %s
        ORDER BY billing_month DESC, invoice_id DESC
        """,
        (cid,),
    )
    payments = fetch_all(
        """
        SELECT p.*, i.billing_month, mp.plan_name, r.restaurant_name
        FROM payments p
        JOIN invoices i ON i.invoice_id = p.invoice_id
        JOIN subscriptions s ON s.subscription_id = i.subscription_id
        JOIN meal_plans mp ON mp.plan_id = s.plan_id
        JOIN restaurants r ON r.restaurant_id = mp.restaurant_id
        WHERE s.customer_id = %s
        ORDER BY p.payment_date DESC
        """,
        (cid,),
    )
    adjustments = fetch_all(
        """
        SELECT ba.*, s.month_year, mp.plan_name
        FROM booking_adjustments ba
        JOIN subscriptions s ON s.subscription_id = ba.subscription_id
        JOIN meal_plans mp ON mp.plan_id = s.plan_id
        WHERE s.customer_id = %s
        ORDER BY ba.created_at DESC
        """,
        (cid,),
    )
    pending_plans = fetch_all(
        """
        SELECT s.subscription_id, s.plan_id, s.month_year, s.status, s.preferred_schedule, s.created_at,
               mp.plan_name, mp.meals_per_month, mp.monthly_price, mp.restaurant_id, r.restaurant_name
        FROM subscriptions s
        JOIN meal_plans mp ON mp.plan_id = s.plan_id
        JOIN restaurants r ON r.restaurant_id = mp.restaurant_id
        WHERE s.customer_id = %s AND s.status = 'pending'
        ORDER BY s.created_at DESC
        """,
        (cid,),
    )
    cart_items = fetch_all(
        """
        SELECT ci.*, mi.item_name, mi.category, mi.image_url, r.restaurant_name,
               ROUND(ci.unit_price * ci.quantity, 2) AS subtotal
        FROM cart_items ci
        JOIN meal_items mi ON mi.item_id = ci.item_id
        JOIN restaurants r ON r.restaurant_id = ci.restaurant_id
        WHERE ci.customer_id = %s AND ci.status = 'in_cart'
        ORDER BY ci.selected_date ASC, ci.cart_item_id ASC
        """,
        (cid,),
    )
    cart_total = round(sum(float(i["subtotal"] or 0) for i in cart_items), 2)
    transactions = fetch_all(
        """
        SELECT pt.*, mp.plan_name, r.restaurant_name
        FROM payment_transactions pt
        LEFT JOIN subscriptions s ON s.subscription_id = pt.subscription_id
        LEFT JOIN meal_plans mp ON mp.plan_id = s.plan_id
        LEFT JOIN restaurants r ON r.restaurant_id = pt.restaurant_id
        WHERE pt.customer_id = %s
        ORDER BY pt.created_at DESC, pt.transaction_id DESC
        """,
        (cid,),
    )
    spending = compute_customer_spending(cid, month)
    return {
        "month": month,
        "pending_plans": pending_plans,
        "cart_items": cart_items,
        "cart_total": cart_total,
        "transactions": transactions,
        "spending": spending,
        "invoices": invoices,
        "payments": payments,
        "adjustments": adjustments,
    }


@router.post("/payments/meal-plan")
def pay_meal_plan(
    payload: MealPlanPayRequest,
    user: dict = Depends(require_roles("customer")),
):
    cid = user["customer_id"]
    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            SELECT s.*, mp.plan_name, mp.monthly_price, mp.restaurant_id, mp.meals_per_month, r.restaurant_name
            FROM subscriptions s
            JOIN meal_plans mp ON mp.plan_id = s.plan_id
            JOIN restaurants r ON r.restaurant_id = mp.restaurant_id
            WHERE s.subscription_id = %s AND s.customer_id = %s
            FOR UPDATE
            """,
            (payload.subscription_id, cid),
        )
        sub = cur.fetchone()
        if not sub:
            raise HTTPException(status_code=404, detail="Meal plan subscription not found.")
        if sub["status"] != "pending":
            raise HTTPException(status_code=400, detail=f"Meal plan is already '{sub['status']}' and cannot be paid again.")

        # Prevent duplicate confirmed payment for same subscription
        cur.execute(
            """
            SELECT transaction_id FROM payment_transactions
            WHERE subscription_id = %s AND transaction_type = 'meal_plan' AND payment_status = 'paid'
            """,
            (payload.subscription_id,),
        )
        if cur.fetchone():
            raise HTTPException(status_code=409, detail="This meal plan already has a confirmed payment.")

        # Check unique active sub rule
        cur.execute(
            """
            SELECT subscription_id FROM subscriptions
            WHERE customer_id = %s AND plan_id = %s AND month_year = %s AND status = 'active' AND subscription_id <> %s
            """,
            (cid, sub["plan_id"], sub["month_year"], payload.subscription_id),
        )
        if cur.fetchone():
            raise HTTPException(status_code=409, detail="You already have an active subscription for this plan and month.")

        amount = round(float(sub["monthly_price"]), 2)
        now_dt = datetime.now()
        suffix = secrets.token_hex(2).upper()
        invoice_no = f"INV-PLAN-{now_dt.strftime('%Y%m%d')}-{suffix}"
        receipt_no = f"RCPT-PLAN-{now_dt.strftime('%Y%m%d')}-{suffix}"
        txn_ref = payload.transaction_ref or f"TXN-PLAN-{now_dt.strftime('%Y%m')}-{secrets.token_hex(3).upper()}"
        summary = f"Meal Plan: {sub['plan_name']} ({sub['month_year']}, {sub['meals_per_month']} meals)"

        cur.execute(
            """
            INSERT INTO payment_transactions (
                invoice_no, customer_id, restaurant_id, transaction_type, subscription_id,
                billing_month, amount, payment_method, payment_status,
                transaction_ref, receipt_no, items_summary, notes, created_at
            ) VALUES (%s,%s,%s,'meal_plan',%s,%s,%s,%s,'paid',%s,%s,%s,%s,NOW())
            """,
            (
                invoice_no, cid, sub["restaurant_id"], sub["subscription_id"],
                sub["month_year"], amount, payload.payment_method,
                txn_ref, receipt_no, summary, payload.notes,
            ),
        )
        txn_id = cur.lastrowid

        cur.execute("UPDATE subscriptions SET status = 'active' WHERE subscription_id = %s", (sub["subscription_id"],))
        cur.execute(
            """
            INSERT INTO notifications (customer_id, user_id, category, title, message)
            VALUES (%s, %s, 'payment', 'Meal Plan Payment Confirmed', %s)
            """,
            (
                cid, user["user_id"],
                f"Paid ৳{amount:,.2f} for {sub['plan_name']} ({sub['month_year']}). Invoice {invoice_no}. Status is now Active.",
            ),
        )

    spending = compute_customer_spending(cid, sub["month_year"])
    return {
        "message": f"Payment confirmed! {sub['plan_name']} is now Active.",
        "invoice": {
            "transaction_id": txn_id,
            "invoice_no": invoice_no,
            "receipt_no": receipt_no,
            "transaction_ref": txn_ref,
            "transaction_type": "meal_plan",
            "items_summary": summary,
            "amount": amount,
            "payment_method": payload.payment_method,
            "payment_status": "paid",
            "created_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "restaurant_name": sub["restaurant_name"],
        },
        "spending": spending,
    }


@router.post("/payments/cart")
def pay_cart_items(
    payload: CartPayRequest,
    user: dict = Depends(require_roles("customer")),
):
    cid = user["customer_id"]
    with db_cursor(commit=True) as cur:
        if payload.cart_item_ids:
            placeholders = ",".join(["%s"] * len(payload.cart_item_ids))
            cur.execute(
                f"""
                SELECT ci.*, mi.item_name
                FROM cart_items ci
                JOIN meal_items mi ON mi.item_id = ci.item_id
                WHERE ci.customer_id = %s AND ci.status = 'in_cart' AND ci.cart_item_id IN ({placeholders})
                FOR UPDATE
                """,
                [cid, *payload.cart_item_ids],
            )
        else:
            cur.execute(
                """
                SELECT ci.*, mi.item_name
                FROM cart_items ci
                JOIN meal_items mi ON mi.item_id = ci.item_id
                WHERE ci.customer_id = %s AND ci.status = 'in_cart'
                FOR UPDATE
                """,
                (cid,),
            )
        items = cur.fetchall()
        if not items:
            raise HTTPException(status_code=400, detail="No unpaid items in cart to pay for.")

        amount = round(sum(float(i["unit_price"]) * int(i["quantity"]) for i in items), 2)
        first_date = min(str(i["selected_date"]) for i in items)
        billing_month = first_date[:7]
        restaurant_id = items[0]["restaurant_id"]
        summary = ", ".join(f"{i['quantity']}× {i['item_name']} ({i['selected_date']})" for i in items)

        now_dt = datetime.now()
        suffix = secrets.token_hex(2).upper()
        invoice_no = f"INV-CART-{now_dt.strftime('%Y%m%d')}-{suffix}"
        receipt_no = f"RCPT-CART-{now_dt.strftime('%Y%m%d')}-{suffix}"
        txn_ref = payload.transaction_ref or f"TXN-CART-{now_dt.strftime('%Y%m')}-{secrets.token_hex(3).upper()}"

        cur.execute(
            """
            INSERT INTO payment_transactions (
                invoice_no, customer_id, restaurant_id, transaction_type, subscription_id,
                billing_month, amount, payment_method, payment_status,
                transaction_ref, receipt_no, items_summary, scheduled_date, notes, created_at
            ) VALUES (%s,%s,%s,'cart',NULL,%s,%s,%s,'paid',%s,%s,%s,%s,%s,NOW())
            """,
            (
                invoice_no, cid, restaurant_id,
                billing_month, amount, payload.payment_method,
                txn_ref, receipt_no, summary, first_date, payload.notes,
            ),
        )
        txn_id = cur.lastrowid

        ids = [i["cart_item_id"] for i in items]
        ph = ",".join(["%s"] * len(ids))
        cur.execute(
            f"UPDATE cart_items SET status = 'paid', transaction_id = %s WHERE cart_item_id IN ({ph})",
            [txn_id, *ids],
        )
        cur.execute(
            """
            INSERT INTO notifications (customer_id, user_id, category, title, message)
            VALUES (%s, %s, 'payment', 'Cart Payment Confirmed', %s)
            """,
            (
                cid, user["user_id"],
                f"Paid ৳{amount:,.2f} for {len(items)} cart item(s). Invoice {invoice_no}.",
            ),
        )

    spending = compute_customer_spending(cid, billing_month)
    return {
        "message": f"Cart payment confirmed! Invoice {invoice_no} generated.",
        "invoice": {
            "transaction_id": txn_id,
            "invoice_no": invoice_no,
            "receipt_no": receipt_no,
            "transaction_ref": txn_ref,
            "transaction_type": "cart",
            "items_summary": summary,
            "amount": amount,
            "payment_method": payload.payment_method,
            "payment_status": "paid",
            "created_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        },
        "spending": spending,
    }


@router.post("/payments")
def make_payment(
    payload: PaymentCreateRequest,
    user: dict = Depends(require_roles("customer")),
):
    cid = user["customer_id"]
    with db_cursor(commit=True) as cur:
        cur.execute(
            "SELECT * FROM v_invoice_balances WHERE invoice_id = %s AND customer_id = %s",
            (payload.invoice_id, cid),
        )
        inv = cur.fetchone()
        if not inv:
            raise HTTPException(status_code=404, detail="Invoice not found.")

        invoice_total = float(inv["invoice_total"])
        already_paid = float(inv["total_paid"])
        remaining = round(invoice_total - already_paid, 2)

        # Business rule #12: payments cannot exceed invoice total
        if payload.amount > remaining + 0.001:
            raise HTTPException(
                status_code=400,
                detail=f"Payment (৳{payload.amount:,.2f}) exceeds outstanding balance (৳{remaining:,.2f}).",
            )

        txn_ref = payload.transaction_ref or f"TXN-{datetime.now().strftime('%Y%m')}-{secrets.token_hex(3).upper()}"
        receipt_no = f"RCPT-{datetime.now().strftime('%Y%m%d')}-{secrets.token_hex(2).upper()}"
        cur.execute(
            """
            INSERT INTO payments (invoice_id, amount, payment_date, payment_method, transaction_ref, receipt_no, notes, verification_status)
            VALUES (%s, %s, NOW(), %s, %s, %s, %s, 'paid')
            """,
            (payload.invoice_id, round(payload.amount, 2), payload.payment_method, txn_ref, receipt_no, payload.notes),
        )
        payment_id = cur.lastrowid

        new_balance = round(max(remaining - payload.amount, 0.0), 2)
        new_status = "paid" if new_balance <= 0.005 else "partial"
        cur.execute("UPDATE invoices SET status = %s WHERE invoice_id = %s", (new_status, payload.invoice_id))
        cur.execute(
            """
            INSERT INTO notifications (customer_id, user_id, category, title, message)
            VALUES (%s, %s, 'payment', 'Payment Receipt Issued', %s)
            """,
            (
                cid,
                user["user_id"],
                f"Received ৳{payload.amount:,.2f} for Invoice #{payload.invoice_id} (Receipt {receipt_no}). Remaining: ৳{new_balance:,.2f}.",
            ),
        )

    return {
        "message": "Payment recorded successfully.",
        "receipt": {
            "payment_id": payment_id,
            "receipt_no": receipt_no,
            "transaction_ref": txn_ref,
            "invoice_id": payload.invoice_id,
            "amount_paid": round(payload.amount, 2),
            "remaining_balance": new_balance,
            "invoice_status": new_status,
            "payment_method": payload.payment_method,
            "paid_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        },
    }


@router.post("/feedback")
def submit_feedback(
    payload: FeedbackCreateRequest,
    user: dict = Depends(require_roles("customer")),
):
    cid = user["customer_id"]
    rec = fetch_one(
        """
        SELECT dr.record_id, dr.confirmation_status, s.customer_id, mi.item_name
        FROM delivery_records dr
        JOIN meal_bookings mb
          ON mb.restaurant_id = dr.restaurant_id AND mb.menu_date = dr.menu_date
         AND mb.entry_no = dr.entry_no AND mb.booking_no = dr.booking_no
        JOIN subscriptions s ON s.subscription_id = mb.subscription_id
        JOIN menu_entries me
          ON me.restaurant_id = mb.restaurant_id AND me.menu_date = mb.menu_date AND me.entry_no = mb.entry_no
        JOIN meal_items mi ON mi.item_id = me.item_id
        WHERE dr.record_id = %s
        """,
        (payload.record_id,),
    )
    if not rec or rec["customer_id"] != cid:
        raise HTTPException(status_code=404, detail="Delivery record not found.")
    # Business rule #10: only delivered meals
    if rec["confirmation_status"] not in ("delivered", "collected", "partial"):
        raise HTTPException(status_code=400, detail="Feedback is only allowed for delivered or collected meals.")

    dup = fetch_one("SELECT feedback_id FROM feedback WHERE record_id = %s", (payload.record_id,))
    if dup:
        raise HTTPException(status_code=409, detail="Feedback has already been submitted for this delivery.")

    fb_id = execute(
        """
        INSERT INTO feedback (record_id, customer_id, rating, taste_rating, freshness_rating, portion_rating, complaint_type, comment)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (
            payload.record_id,
            cid,
            payload.rating,
            payload.taste_rating,
            payload.freshness_rating,
            payload.portion_rating,
            payload.complaint_type,
            payload.comment,
        ),
    )
    return {"message": f"Thank you for rating {rec['item_name']}!", "feedback_id": fb_id}


@router.get("/notifications")
def list_notifications(user: dict = Depends(require_roles("customer"))):
    rows = fetch_all(
        """
        SELECT * FROM notifications
        WHERE customer_id = %s OR user_id = %s
        ORDER BY is_read ASC, created_at DESC
        LIMIT 30
        """,
        (user["customer_id"], user["user_id"]),
    )
    return {"notifications": rows}


@router.post("/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: int,
    user: dict = Depends(require_roles("customer")),
):
    execute(
        """
        UPDATE notifications SET is_read = 1
        WHERE notification_id = %s AND (customer_id = %s OR user_id = %s)
        """,
        (notification_id, user["customer_id"], user["user_id"]),
    )
    return {"message": "Marked as read."}

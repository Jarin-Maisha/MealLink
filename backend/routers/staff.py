from fastapi import APIRouter, Depends, HTTPException, Query
from pymysql.err import IntegrityError
from ..db import db_cursor, execute, fetch_all, fetch_one
from ..schemas import (
    DeliveryConfirmRequest,
    MealIssueCreateRequest,
    MealIssueUpdateRequest,
    OrderPrepStatusRequest,
    PrepStatusUpdateRequest,
    PrepUpsertRequest,
)
from ..security import require_roles

router = APIRouter(prefix="/api/staff", tags=["Restaurant Staff Operations"])


@router.get("/dashboard")
def staff_dashboard(
    date: str = Query(default="2026-12-23", pattern=r"^\d{4}-\d{2}-\d{2}$"),
    user: dict = Depends(require_roles("staff", "manager")),
):
    rid = user["restaurant_id"]
    restaurant = fetch_one("SELECT * FROM restaurants WHERE restaurant_id = %s", (rid,))
    preparations = fetch_all(
        """
        SELECT * FROM v_meal_preparation_summary
        WHERE restaurant_id = %s AND prep_date = %s
        ORDER BY FIELD(meal_slot, 'Breakfast', 'Lunch', 'Dinner', 'Snacks'), item_name
        """,
        (rid, date),
    )
    menu_items = fetch_all(
        """
        SELECT me.item_id, mi.item_name, mi.category, me.meal_slot,
               COALESCE(SUM(CASE WHEN mb.status <> 'cancelled' THEN mb.quantity ELSE 0 END), 0) AS booked_qty,
               me.available_qty
        FROM menu_entries me
        JOIN meal_items mi ON mi.item_id = me.item_id
        LEFT JOIN meal_bookings mb
          ON mb.restaurant_id = me.restaurant_id AND mb.menu_date = me.menu_date AND mb.entry_no = me.entry_no
        WHERE me.restaurant_id = %s AND me.menu_date = %s
        GROUP BY me.item_id, mi.item_name, mi.category, me.meal_slot, me.available_qty
        ORDER BY FIELD(me.meal_slot, 'Breakfast', 'Lunch', 'Dinner', 'Snacks'), mi.item_name
        """,
        (rid, date),
    )
    deliveries = fetch_all(
        """
        SELECT mb.restaurant_id, mb.menu_date, mb.entry_no, mb.booking_no,
               mb.quantity, mb.meal_cost, mb.status AS booking_status,mb.prep_status, mb.portion_size, mb.special_request,
               c.name AS customer_name, c.address,
               me.meal_slot, mi.item_name, mi.category,
               dr.record_id, dr.confirmation_status, dr.qty_received, dr.actual_cost, dr.delivered_date,
               dr.substitution_applied, dr.notes AS delivery_notes
        FROM meal_bookings mb
        JOIN subscriptions s ON s.subscription_id = mb.subscription_id
        JOIN customers c ON c.customer_id = s.customer_id
        JOIN menu_entries me
          ON me.restaurant_id = mb.restaurant_id AND me.menu_date = mb.menu_date AND me.entry_no = mb.entry_no
        JOIN meal_items mi ON mi.item_id = me.item_id
        LEFT JOIN delivery_records dr
          ON dr.restaurant_id = mb.restaurant_id AND dr.menu_date = mb.menu_date
         AND dr.entry_no = mb.entry_no AND dr.booking_no = mb.booking_no
        WHERE mb.restaurant_id = %s AND mb.menu_date = %s AND mb.status <> 'cancelled' AND s.status<>'pending'
        ORDER BY FIELD(me.meal_slot, 'Breakfast', 'Lunch', 'Dinner', 'Snacks'), c.name
        """,
        (rid, date),
    )
    issues = fetch_all(
        """
        SELECT iss.*, mi.item_name, c.name AS customer_name, u.full_name AS reported_by_name
        FROM meal_issues iss
        JOIN meal_bookings mb
          ON mb.restaurant_id = iss.restaurant_id AND mb.menu_date = iss.menu_date
         AND mb.entry_no = iss.entry_no AND mb.booking_no = iss.booking_no
        JOIN subscriptions s ON s.subscription_id = mb.subscription_id
        JOIN customers c ON c.customer_id = s.customer_id
        JOIN menu_entries me
          ON me.restaurant_id = mb.restaurant_id AND me.menu_date = mb.menu_date AND me.entry_no = mb.entry_no
        JOIN meal_items mi ON mi.item_id = me.item_id
        LEFT JOIN users u ON u.user_id = iss.reported_by_user_id
        WHERE iss.restaurant_id = %s
        ORDER BY FIELD(iss.resolution_status, 'open', 'investigating', 'resolved'), iss.created_at DESC
        LIMIT 25
        """,
        (rid,),
    )
    return {
        "restaurant": restaurant,
        "date": date,
        "preparations": preparations,
        "menu_items": menu_items,
        "deliveries": deliveries,
        "issues": issues,
    }


@router.post("/preparations")
def upsert_preparation(
    payload: PrepUpsertRequest,
    user: dict = Depends(require_roles("staff", "manager")),
):
    rid = user["restaurant_id"]
    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            INSERT INTO meal_preparations (
                restaurant_id, item_id, prep_date, meal_slot, prep_mode,
                forecast_qty, prepared_qty, served_qty, actual_qty, leftover_qty, prep_status, notes
            ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
            ON DUPLICATE KEY UPDATE
              prep_mode = VALUES(prep_mode),
              forecast_qty = VALUES(forecast_qty),
              prepared_qty = VALUES(prepared_qty),
              served_qty = VALUES(served_qty),
              actual_qty = VALUES(actual_qty),
              leftover_qty = VALUES(leftover_qty),
              prep_status = VALUES(prep_status),
              notes = VALUES(notes)
            """,
            (
                rid,
                payload.item_id,
                payload.prep_date,
                payload.meal_slot,
                payload.prep_mode,
                payload.forecast_qty,
                payload.prepared_qty,
                payload.served_qty,
                payload.actual_qty,
                payload.leftover_qty,
                payload.prep_status,
                payload.notes,
            ),
        )
    wasted_qty = payload.prepared_qty - payload.actual_qty
    return {
        "message": f"Preparation record saved (derived wastage: {wasted_qty} portions).",
        "wasted_qty": wasted_qty,
    }


@router.patch("/preparations/status")
def update_preparation_status(
    payload: PrepStatusUpdateRequest,
    user: dict = Depends(require_roles("staff", "manager")),
):
    rid = user["restaurant_id"]
    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            SELECT prep_status FROM meal_preparations
            WHERE restaurant_id = %s AND item_id = %s AND prep_date = %s AND meal_slot = %s
            """,
            (rid, payload.item_id, payload.prep_date, payload.meal_slot),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Preparation record not found.")
        cur.execute(
            """
            UPDATE meal_preparations
            SET prep_status = %s
            WHERE restaurant_id = %s AND item_id = %s AND prep_date = %s AND meal_slot = %s
            """,
            (payload.prep_status, rid, payload.item_id, payload.prep_date, payload.meal_slot),
        )
    return {
        "message": f"Preparation status updated to '{payload.prep_status.title()}'.",
        "prep_status": payload.prep_status,
    }
@router.patch("/orders/prep-status")
def update_order_prep_status(
    payload: OrderPrepStatusRequest,
    user: dict = Depends(require_roles("staff", "manager")),
):
    key = (user["restaurant_id"], payload.menu_date, payload.entry_no, payload.booking_no)
    where = "restaurant_id = %s AND menu_date = %s AND entry_no = %s AND booking_no = %s"
    if not fetch_one(f"SELECT booking_no FROM meal_bookings WHERE {where} AND status <> 'cancelled'", key):
        raise HTTPException(status_code=404, detail="Order not found.")
    execute(f"UPDATE meal_bookings SET prep_status = %s WHERE {where}", (payload.prep_status, *key))
    return {"message": f"Order marked as {payload.prep_status.title()}."}

@router.post("/confirm-delivery")
def confirm_delivery(
    payload: DeliveryConfirmRequest,
    user: dict = Depends(require_roles("staff", "manager")),
):
    rid = user["restaurant_id"]
    if payload.restaurant_id != rid:
        raise HTTPException(status_code=403, detail="Cannot confirm delivery for another restaurant.")

    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            SELECT mb.*, me.price_on_day, s.customer_id
            FROM meal_bookings mb
            JOIN menu_entries me
              ON me.restaurant_id = mb.restaurant_id AND me.menu_date = mb.menu_date AND me.entry_no = mb.entry_no
            JOIN subscriptions s ON s.subscription_id = mb.subscription_id
            WHERE mb.restaurant_id = %s AND mb.menu_date = %s AND mb.entry_no = %s AND mb.booking_no = %s
            FOR UPDATE
            """,
            (payload.restaurant_id, payload.menu_date, payload.entry_no, payload.booking_no),
        )
        bk = cur.fetchone()
        if not bk:
            raise HTTPException(status_code=404, detail="Booking not found.")

        # Business rule #9: ONLY delivered / collected / partial charged
        if payload.confirmation_status == "missed":
            actual_cost = 0.00
            qty_received = 0
            new_booking_status = "missed"
        else:
            qty_received = payload.qty_received
            actual_cost = round(float(bk["price_on_day"]) * qty_received, 2)
            new_booking_status = "delivered"

        # Business rule #8: at most one delivery record per booking (upsert or block duplicate)
        cur.execute(
            """
            SELECT record_id FROM delivery_records
            WHERE restaurant_id = %s AND menu_date = %s AND entry_no = %s AND booking_no = %s
            """,
            (payload.restaurant_id, payload.menu_date, payload.entry_no, payload.booking_no),
        )
        existing = cur.fetchone()
        if existing:
            cur.execute(
                """
                UPDATE delivery_records
                SET confirmation_status=%s, qty_received=%s, actual_cost=%s,
                    substitution_applied=%s, notes=%s, confirmed_by_user_id=%s, delivered_date=NOW()
                WHERE record_id=%s
                """,
                (
                    payload.confirmation_status,
                    qty_received,
                    actual_cost,
                    payload.substitution_applied,
                    payload.notes,
                    user["user_id"],
                    existing["record_id"],
                ),
            )
            record_id = existing["record_id"]
        else:
            cur.execute(
                """
                INSERT INTO delivery_records (
                    restaurant_id, menu_date, entry_no, booking_no,
                    delivered_date, actual_cost, confirmation_status, qty_received,
                    substitution_applied, notes, confirmed_by_user_id
                ) VALUES (%s,%s,%s,%s,NOW(),%s,%s,%s,%s,%s,%s)
                """,
                (
                    payload.restaurant_id,
                    payload.menu_date,
                    payload.entry_no,
                    payload.booking_no,
                    actual_cost,
                    payload.confirmation_status,
                    qty_received,
                    payload.substitution_applied,
                    payload.notes,
                    user["user_id"],
                ),
            )
            record_id = cur.lastrowid

        cur.execute(
            """
            UPDATE meal_bookings SET status = %s
            WHERE restaurant_id = %s AND menu_date = %s AND entry_no = %s AND booking_no = %s
            """,
            (new_booking_status, payload.restaurant_id, payload.menu_date, payload.entry_no, payload.booking_no),
        )

    return {
        "message": f"Meal marked as '{payload.confirmation_status}'. Charged: ৳{actual_cost:,.0f}.",
        "record_id": record_id,
        "actual_cost": actual_cost,
    }


@router.post("/issues")
def log_issue(
    payload: MealIssueCreateRequest,
    user: dict = Depends(require_roles("staff", "manager")),
):
    if payload.restaurant_id != user["restaurant_id"]:
        raise HTTPException(status_code=403, detail="Cannot log issue for another restaurant.")
    issue_id = execute(
        """
        INSERT INTO meal_issues (
            restaurant_id, menu_date, entry_no, booking_no, reported_by_user_id, issue_type, description
        ) VALUES (%s,%s,%s,%s,%s,%s,%s)
        """,
        (
            payload.restaurant_id,
            payload.menu_date,
            payload.entry_no,
            payload.booking_no,
            user["user_id"],
            payload.issue_type,
            payload.description.strip(),
        ),
    )
    return {"message": "Meal issue logged.", "issue_id": issue_id}


@router.put("/issues/{issue_id}")
def update_issue(
    issue_id: int,
    payload: MealIssueUpdateRequest,
    user: dict = Depends(require_roles("staff", "manager")),
):
    iss = fetch_one(
        "SELECT issue_id FROM meal_issues WHERE issue_id = %s AND restaurant_id = %s",
        (issue_id, user["restaurant_id"]),
    )
    if not iss:
        raise HTTPException(status_code=404, detail="Issue not found.")
    execute(
        "UPDATE meal_issues SET resolution_status = %s, resolution_note = %s WHERE issue_id = %s",
        (payload.resolution_status, payload.resolution_note, issue_id),
    )
    return {"message": "Issue status updated."}

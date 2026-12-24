from typing import Optional
from fastapi import APIRouter, Depends, Query
from ..db import fetch_all, fetch_one
from ..security import get_optional_user

router = APIRouter(prefix="/api/catalog", tags=["Public Catalog & Menus"])


def check_item_conflicts_for_customer(customer_id: int, item_id: int) -> dict:
    """Return allergen conflicts and diet-restriction violations for a customer + meal item."""
    allergen_conflicts = fetch_all(
        """
        SELECT a.allergen_id, a.name, ca.severity
        FROM meal_item_allergens mia
        JOIN customer_allergies ca ON ca.allergen_id = mia.allergen_id
        JOIN allergens a ON a.allergen_id = mia.allergen_id
        WHERE mia.item_id = %s AND ca.customer_id = %s
        ORDER BY FIELD(ca.severity, 'severe', 'moderate', 'mild'), a.name
        """,
        (item_id, customer_id),
    )

    item = fetch_one("SELECT * FROM meal_items WHERE item_id = %s", (item_id,))
    restrictions = fetch_all(
        """
        SELECT dr.name
        FROM customer_diet_restrictions cdr
        JOIN diet_restrictions dr ON dr.restriction_id = cdr.restriction_id
        WHERE cdr.customer_id = %s
        """,
        (customer_id,),
    )
    diet_violations = []
    if item:
        for r in restrictions:
            rname = r["name"].lower()
            if rname == "vegetarian" and not item["is_vegetarian"]:
                diet_violations.append("Not Vegetarian")
            elif rname == "gluten-free" and not item["is_gluten_free"]:
                diet_violations.append("Contains Gluten (Not Gluten-Free)")
            elif rname == "keto" and not item["is_keto"]:
                diet_violations.append("Not Keto-Friendly")
            elif rname == "lactose-free" and not item["is_lactose_free"]:
                diet_violations.append("May Contain Lactose")

    return {
        "has_conflict": bool(allergen_conflicts or diet_violations),
        "allergen_conflicts": allergen_conflicts,
        "diet_violations": diet_violations,
    }


@router.get("/restaurants")
def list_restaurants():
    rows = fetch_all(
        """
        SELECT r.*,
               COUNT(DISTINCT mp.plan_id) AS plan_count,
               COUNT(DISTINCT mi.item_id) AS dish_count
        FROM restaurants r
        LEFT JOIN meal_plans mp ON mp.restaurant_id = r.restaurant_id AND mp.is_active = 1
        LEFT JOIN meal_items mi ON mi.restaurant_id = r.restaurant_id
        GROUP BY r.restaurant_id
        ORDER BY r.restaurant_id
        """
    )
    return {"restaurants": rows}


@router.get("/plans")
def list_plans(restaurant_id: Optional[int] = None):
    if restaurant_id:
        rows = fetch_all(
            """
            SELECT mp.*, r.restaurant_name, r.location, r.specialty_category,
                   COUNT(DISTINCT CASE WHEN s.status = 'active' THEN s.subscription_id END) AS active_subscribers
            FROM meal_plans mp
            JOIN restaurants r ON r.restaurant_id = mp.restaurant_id
            LEFT JOIN subscriptions s ON s.plan_id = mp.plan_id
            WHERE mp.is_active = 1 AND mp.restaurant_id = %s
            GROUP BY mp.plan_id
            ORDER BY mp.monthly_price
            """,
            (restaurant_id,),
        )
    else:
        rows = fetch_all(
            """
            SELECT mp.*, r.restaurant_name, r.location, r.specialty_category,
                   COUNT(DISTINCT CASE WHEN s.status = 'active' THEN s.subscription_id END) AS active_subscribers
            FROM meal_plans mp
            JOIN restaurants r ON r.restaurant_id = mp.restaurant_id
            LEFT JOIN subscriptions s ON s.plan_id = mp.plan_id
            WHERE mp.is_active = 1
            GROUP BY mp.plan_id
            ORDER BY r.restaurant_id, mp.monthly_price
            """
        )
    return {"plans": rows}


@router.get("/items")
def list_items(
    category: Optional[str] = None,
    restaurant_id: Optional[int] = None,
    user: Optional[dict] = Depends(get_optional_user),
):
    conditions = ["1=1"]
    params: list = []
    if category and category != "All":
        conditions.append("mi.category = %s")
        params.append(category)
    if restaurant_id:
        conditions.append("mi.restaurant_id = %s")
        params.append(restaurant_id)

    where_sql = " AND ".join(conditions)
    items = fetch_all(
        f"""
        SELECT mi.*, r.restaurant_name, r.location,
               GROUP_CONCAT(DISTINCT a.name ORDER BY a.name SEPARATOR ', ') AS allergens,
               ROUND(AVG(f.rating), 1) AS avg_rating,
               COUNT(DISTINCT f.feedback_id) AS review_count
        FROM meal_items mi
        JOIN restaurants r ON r.restaurant_id = mi.restaurant_id
        LEFT JOIN meal_item_allergens mia ON mia.item_id = mi.item_id
        LEFT JOIN allergens a ON a.allergen_id = mia.allergen_id
        LEFT JOIN menu_entries me ON me.item_id = mi.item_id
        LEFT JOIN delivery_records dr
          ON dr.restaurant_id = me.restaurant_id
         AND dr.menu_date = me.menu_date
         AND dr.entry_no = me.entry_no
        LEFT JOIN feedback f ON f.record_id = dr.record_id
        WHERE {where_sql}
        GROUP BY mi.item_id
        ORDER BY FIELD(mi.category, 'Seafood', 'Vegetarian', 'BBQ / Meat'), mi.item_id
        """,
        params,
    )

    if user and user.get("customer_id"):
        cid = user["customer_id"]
        for item in items:
            item["conflict_info"] = check_item_conflicts_for_customer(cid, item["item_id"])

    return {"items": items}


@router.get("/menus")
def list_daily_menus(
    month: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    restaurant_id: Optional[int] = None,
    user: Optional[dict] = Depends(get_optional_user),
):
    conditions = ["1=1"]
    params: list = []
    if month:
        conditions.append("DATE_FORMAT(dm.menu_date, '%%Y-%%m') = %s")
        params.append(month)
    if restaurant_id:
        conditions.append("dm.restaurant_id = %s")
        params.append(restaurant_id)

    where_sql = " AND ".join(conditions)
    entries = fetch_all(
        f"""
        SELECT dm.restaurant_id, r.restaurant_name, dm.menu_date,
               dm.modify_cutoff_time, dm.booking_cutoff_time, dm.notes AS menu_notes,
               me.entry_no, me.item_id, me.meal_slot, me.available_qty, me.price_on_day,
               mi.item_name, mi.category, mi.description, mi.calories, mi.image_url,
               mi.highlight_1, mi.highlight_2, mi.highlight_3,
               mi.is_vegetarian, mi.is_non_veg, mi.is_gluten_free, mi.is_keto, mi.is_lactose_free,
               GROUP_CONCAT(DISTINCT a.name ORDER BY a.name SEPARATOR ', ') AS allergens,
               COALESCE(MAX(bk.booked_qty), 0) AS booked_qty,
               GREATEST(me.available_qty - COALESCE(MAX(bk.booked_qty), 0), 0) AS remaining_qty,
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
        WHERE {where_sql}
        GROUP BY dm.restaurant_id, dm.menu_date, me.entry_no
        ORDER BY dm.menu_date, FIELD(me.meal_slot, 'Breakfast', 'Lunch', 'Dinner', 'Snacks'), me.entry_no
        """,
        params,
    )

    if user and user.get("customer_id"):
        cid = user["customer_id"]
        for entry in entries:
            entry["conflict_info"] = check_item_conflicts_for_customer(cid, entry["item_id"])

    return {"entries": entries}


@router.get("/lookups")
def get_lookups():
    return {
        "allergens": fetch_all("SELECT * FROM allergens ORDER BY name"),
        "diet_restrictions": fetch_all("SELECT * FROM diet_restrictions ORDER BY name"),
        "ingredients": fetch_all("SELECT * FROM ingredients ORDER BY name"),
    }


@router.get("/check-conflicts/{item_id}")
def check_conflicts(item_id: int, user: Optional[dict] = Depends(get_optional_user)):
    if not user or not user.get("customer_id"):
        return {"has_conflict": False, "allergen_conflicts": [], "diet_violations": []}
    return check_item_conflicts_for_customer(user["customer_id"], item_id)

from fastapi import APIRouter, Depends, HTTPException, status
from ..db import db_cursor, fetch_all, fetch_one, serialize_row
from ..schemas import (
    LoginRequest,
    MealPreferenceRequest,
    ProfileUpdateRequest,
    RegisterRequest,
)
from ..security import (
    create_session,
    delete_session,
    get_current_user,
    hash_password,
    require_roles,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication & Profile"])


@router.post("/register")
def register(payload: RegisterRequest):
    email = payload.email.strip().lower()
    existing = fetch_one("SELECT user_id FROM users WHERE email = %s", (email,))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    pw_hash = hash_password(payload.password)
    with db_cursor(commit=True) as cur:
        customer_id = None
        restaurant_id = None

        if payload.role == "customer":
            cur.execute(
                """
                INSERT INTO customers (name, address, phone, email, calorie_limit, customer_type)
                VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (
                    payload.full_name.strip(),
                    payload.address or "Campus Residence",
                    payload.phone or "+880 1700-000000",
                    email,
                    payload.calorie_limit or 2000,
                    payload.customer_type or "regular",
                ),
            )
            customer_id = cur.lastrowid
            if payload.customer_type == "membership_holder":
                cur.execute(
                    """
                    INSERT INTO membership_holders (customer_id, membership_tier, member_since, discount_pct)
                    VALUES (%s, 'silver', CURDATE(), 5.00)
                    """,
                    (customer_id,),
                )
            else:
                cur.execute(
                    """
                    INSERT INTO regular_customers (customer_id, signup_source, notes)
                    VALUES (%s, 'MealLink Web App', 'Self-registered resident')
                    """,
                    (customer_id,),
                )
        else:
            restaurant_id = payload.restaurant_id or 1
            cur.execute(
                "SELECT restaurant_id FROM restaurants WHERE restaurant_id = %s",
                (restaurant_id,),
            )
            if not cur.fetchone():
                raise HTTPException(status_code=400, detail="Selected restaurant not found.")

        cur.execute(
            """
            INSERT INTO users (email, password_hash, full_name, role, customer_id, restaurant_id, is_active)
            VALUES (%s, %s, %s, %s, %s, %s, 1)
            """,
            (email, pw_hash, payload.full_name.strip(), payload.role, customer_id, restaurant_id),
        )
        user_id = cur.lastrowid

    token, expires_at = create_session(user_id)
    user = fetch_one(
        """
        SELECT u.user_id, u.email, u.full_name, u.role, u.customer_id, u.restaurant_id,
               r.restaurant_name, c.customer_type, c.calorie_limit
        FROM users u
        LEFT JOIN restaurants r ON r.restaurant_id = u.restaurant_id
        LEFT JOIN customers c ON c.customer_id = u.customer_id
        WHERE u.user_id = %s
        """,
        (user_id,),
    )
    return {
        "message": "Registration successful.",
        "token": token,
        "expires_at": expires_at,
        "user": user,
    }


@router.post("/login")
def login(payload: LoginRequest):
    email = payload.email.strip().lower()
    full_name = payload.full_name.strip() or email.split("@")[0].title()
    role = payload.role
    chosen_restaurant_id = payload.restaurant_id or 1

    with db_cursor(commit=True) as cur:
        cur.execute(
            "SELECT * FROM users WHERE email = %s",
            (email,),
        )
        row = cur.fetchone()

        if not row:
            customer_id = None
            restaurant_id = None

            if role == "customer":
                cur.execute(
                    "SELECT customer_id FROM customers WHERE email = %s",
                    (email,),
                )
                existing_cust = cur.fetchone()
                if existing_cust:
                    customer_id = existing_cust["customer_id"]
                else:
                    cur.execute(
                        """
                        INSERT INTO customers (name, address, phone, email, calorie_limit, customer_type)
                        VALUES (%s, 'Campus Residence', '+880 1700-000000', %s, 2000, 'regular')
                        """,
                        (full_name, email),
                    )
                    customer_id = cur.lastrowid
                    cur.execute(
                        """
                        INSERT INTO regular_customers (customer_id, signup_source, notes)
                        VALUES (%s, 'MealLink Quick Sign-In', 'Auto-created on sign-in')
                        """,
                        (customer_id,),
                    )
            else:
                cur.execute(
                    "SELECT restaurant_id FROM restaurants WHERE restaurant_id = %s",
                    (chosen_restaurant_id,),
                )
                if not cur.fetchone():
                    chosen_restaurant_id = 1
                restaurant_id = chosen_restaurant_id

            pw_hash = hash_password(payload.password or "meallink-passwordless")
            cur.execute(
                """
                INSERT INTO users (email, password_hash, full_name, role, customer_id, restaurant_id, is_active)
                VALUES (%s, %s, %s, %s, %s, %s, 1)
                """,
                (email, pw_hash, full_name, role, customer_id, restaurant_id),
            )
            user_id = cur.lastrowid
        else:
            user_id = row["user_id"]
            customer_id = row["customer_id"]
            restaurant_id = row["restaurant_id"]

            if role == "customer" and not customer_id:
                cur.execute("SELECT customer_id FROM customers WHERE email = %s", (email,))
                existing_cust = cur.fetchone()
                if existing_cust:
                    customer_id = existing_cust["customer_id"]
                else:
                    cur.execute(
                        """
                        INSERT INTO customers (name, address, phone, email, calorie_limit, customer_type)
                        VALUES (%s, 'Campus Residence', '+880 1700-000000', %s, 2000, 'regular')
                        """,
                        (full_name, email),
                    )
                    customer_id = cur.lastrowid
                    cur.execute(
                        """
                        INSERT INTO regular_customers (customer_id, signup_source, notes)
                        VALUES (%s, 'MealLink Quick Sign-In', 'Auto-created on role switch')
                        """,
                        (customer_id,),
                    )
            elif role in ("manager", "staff") and not restaurant_id:
                restaurant_id = chosen_restaurant_id

            cur.execute(
                """
                UPDATE users
                SET full_name = %s, role = %s, customer_id = %s, restaurant_id = %s, is_active = 1
                WHERE user_id = %s
                """,
                (full_name, role, customer_id, restaurant_id, user_id),
            )
            if customer_id:
                cur.execute(
                    "UPDATE customers SET name = %s WHERE customer_id = %s",
                    (full_name, customer_id),
                )

    token, expires_at = create_session(user_id)
    user = fetch_one(
        """
        SELECT u.user_id, u.email, u.full_name, u.role, u.customer_id, u.restaurant_id,
               u.is_active, r.restaurant_name, c.customer_type, c.calorie_limit
        FROM users u
        LEFT JOIN restaurants r ON r.restaurant_id = u.restaurant_id
        LEFT JOIN customers c ON c.customer_id = u.customer_id
        WHERE u.user_id = %s
        """,
        (user_id,),
    )
    return {
        "message": "Login successful.",
        "token": token,
        "expires_at": expires_at,
        "user": user,
    }


@router.post("/logout")
def logout(user: dict = Depends(get_current_user)):
    delete_session(user["token"])
    return {"message": "Logged out successfully."}


@router.get("/me")
def me(user: dict = Depends(get_current_user)):
    data = {k: v for k, v in user.items() if k != "token"}
    return {"user": data}


@router.get("/profile")
def get_customer_profile(user: dict = Depends(require_roles("customer"))):
    cid = user["customer_id"]
    customer = fetch_one(
        """
        SELECT c.*, mh.membership_tier, mh.member_since, mh.discount_pct,
               rc.signup_source, rc.notes AS regular_notes
        FROM customers c
        LEFT JOIN membership_holders mh ON mh.customer_id = c.customer_id
        LEFT JOIN regular_customers rc ON rc.customer_id = c.customer_id
        WHERE c.customer_id = %s
        """,
        (cid,),
    )
    diet_restrictions = fetch_all(
        """
        SELECT dr.restriction_id, dr.name, dr.description
        FROM customer_diet_restrictions cdr
        JOIN diet_restrictions dr ON dr.restriction_id = cdr.restriction_id
        WHERE cdr.customer_id = %s
        ORDER BY dr.name
        """,
        (cid,),
    )
    allergies = fetch_all(
        """
        SELECT a.allergen_id, a.name, a.severity_note, ca.severity
        FROM customer_allergies ca
        JOIN allergens a ON a.allergen_id = ca.allergen_id
        WHERE ca.customer_id = %s
        ORDER BY a.name
        """,
        (cid,),
    )
    preferences = fetch_all(
        """
        SELECT cmp.item_id, cmp.preference_type, cmp.portion_preference, cmp.notes,
               mi.item_name, mi.category, mi.price, mi.image_url, r.restaurant_name
        FROM customer_meal_preferences cmp
        JOIN meal_items mi ON mi.item_id = cmp.item_id
        JOIN restaurants r ON r.restaurant_id = mi.restaurant_id
        WHERE cmp.customer_id = %s
        ORDER BY cmp.preference_type, mi.item_name
        """,
        (cid,),
    )
    all_restrictions = fetch_all("SELECT * FROM diet_restrictions ORDER BY name")
    all_allergens = fetch_all("SELECT * FROM allergens ORDER BY name")
    return {
        "customer": customer,
        "diet_restrictions": diet_restrictions,
        "allergies": allergies,
        "preferences": preferences,
        "all_restrictions": all_restrictions,
        "all_allergens": all_allergens,
    }


@router.put("/profile")
def update_customer_profile(
    payload: ProfileUpdateRequest,
    user: dict = Depends(require_roles("customer")),
):
    cid = user["customer_id"]
    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            UPDATE customers
            SET name = %s, address = %s, phone = %s, calorie_limit = %s
            WHERE customer_id = %s
            """,
            (payload.full_name.strip(), payload.address.strip(), payload.phone.strip(), payload.calorie_limit, cid),
        )
        cur.execute("UPDATE users SET full_name = %s WHERE user_id = %s", (payload.full_name.strip(), user["user_id"]))

        # Replace multivalued diet restrictions
        cur.execute("DELETE FROM customer_diet_restrictions WHERE customer_id = %s", (cid,))
        for rid in set(payload.diet_restriction_ids):
            cur.execute(
                "INSERT INTO customer_diet_restrictions (customer_id, restriction_id) VALUES (%s, %s)",
                (cid, int(rid)),
            )

        # Replace M:N allergies
        cur.execute("DELETE FROM customer_allergies WHERE customer_id = %s", (cid,))
        seen_allergens = set()
        for entry in payload.allergies:
            aid = int(entry.get("allergen_id", 0))
            if aid <= 0 or aid in seen_allergens:
                continue
            seen_allergens.add(aid)
            sev = entry.get("severity", "moderate")
            if sev not in ("mild", "moderate", "severe"):
                sev = "moderate"
            cur.execute(
                "INSERT INTO customer_allergies (customer_id, allergen_id, severity) VALUES (%s, %s, %s)",
                (cid, aid, sev),
            )

    return {"message": "Profile, dietary restrictions, and allergies saved."}


@router.post("/preferences")
def upsert_meal_preference(
    payload: MealPreferenceRequest,
    user: dict = Depends(require_roles("customer")),
):
    cid = user["customer_id"]
    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            INSERT INTO customer_meal_preferences (customer_id, item_id, preference_type, portion_preference, notes)
            VALUES (%s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
              preference_type = VALUES(preference_type),
              portion_preference = VALUES(portion_preference),
              notes = VALUES(notes)
            """,
            (cid, payload.item_id, payload.preference_type, payload.portion_preference, payload.notes),
        )
    return {"message": "Meal preference updated."}


@router.delete("/preferences/{item_id}")
def delete_meal_preference(
    item_id: int,
    user: dict = Depends(require_roles("customer")),
):
    with db_cursor(commit=True) as cur:
        cur.execute(
            "DELETE FROM customer_meal_preferences WHERE customer_id = %s AND item_id = %s",
            (user["customer_id"], item_id),
        )
    return {"message": "Meal preference removed."}

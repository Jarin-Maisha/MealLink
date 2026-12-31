-- =============================================================================
-- MealLink: Monthly Meal Management System
-- Tagline: "Your Meals, Your Budget, Your Way."
-- Database Engine: XAMPP MariaDB / MySQL-compatible (InnoDB, utf8mb4)
-- Importable directly into phpMyAdmin or via mysql CLI
-- =============================================================================

CREATE DATABASE IF NOT EXISTS meallink_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE meallink_db;

SET FOREIGN_KEY_CHECKS = 0;

-- Drop views first
DROP VIEW IF EXISTS v_dish_quality_stats;
DROP VIEW IF EXISTS v_meal_preparation_summary;
DROP VIEW IF EXISTS v_invoice_balances;
DROP VIEW IF EXISTS v_subscription_financials;

-- Drop tables in reverse dependency order
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS booking_adjustments;
DROP TABLE IF EXISTS meal_issues;
DROP TABLE IF EXISTS feedback;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS invoices;
DROP TABLE IF EXISTS customer_allergies;
DROP TABLE IF EXISTS meal_item_allergens;
DROP TABLE IF EXISTS customer_meal_preferences;
DROP TABLE IF EXISTS meal_preparations;
DROP TABLE IF EXISTS delivery_records;
DROP TABLE IF EXISTS meal_bookings;
DROP TABLE IF EXISTS menu_entries;
DROP TABLE IF EXISTS daily_menus;
DROP TABLE IF EXISTS meal_item_ingredients;
DROP TABLE IF EXISTS ingredients;
DROP TABLE IF EXISTS subscriptions;
DROP TABLE IF EXISTS meal_plans;
DROP TABLE IF EXISTS meal_items;
DROP TABLE IF EXISTS customer_diet_restrictions;
DROP TABLE IF EXISTS regular_customers;
DROP TABLE IF EXISTS membership_holders;
DROP TABLE IF EXISTS user_sessions;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS customers;
DROP TABLE IF EXISTS restaurants;
DROP TABLE IF EXISTS allergens;
DROP TABLE IF EXISTS diet_restrictions;

SET FOREIGN_KEY_CHECKS = 1;

-- =============================================================================
-- 1. LOOKUP TABLES: DIET RESTRICTIONS, ALLERGENS, INGREDIENTS
-- =============================================================================

CREATE TABLE diet_restrictions (
    restriction_id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(60) NOT NULL UNIQUE,
    description VARCHAR(255) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE allergens (
    allergen_id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(60) NOT NULL UNIQUE,
    severity_note VARCHAR(255) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE ingredients (
    ingredient_id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    unit VARCHAR(30) NOT NULL DEFAULT 'g'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 2. RESTAURANTS
-- =============================================================================

CREATE TABLE restaurants (
    restaurant_id INT AUTO_INCREMENT PRIMARY KEY,
    restaurant_name VARCHAR(120) NOT NULL,
    location VARCHAR(180) NOT NULL,
    contact VARCHAR(80) NOT NULL,
    description VARCHAR(300) DEFAULT NULL,
    specialty_category ENUM('Seafood', 'Vegetarian', 'BBQ / Meat') NOT NULL DEFAULT 'Vegetarian',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 3. CUSTOMERS (Disjoint specialization: membership_holder vs regular)
-- =============================================================================

CREATE TABLE customers (
    customer_id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    address VARCHAR(255) NOT NULL,
    phone VARCHAR(40) NOT NULL,
    email VARCHAR(160) NOT NULL UNIQUE,
    calorie_limit INT NOT NULL DEFAULT 2000 CHECK (calorie_limit BETWEEN 800 AND 6000),
    customer_type ENUM('membership_holder', 'regular') NOT NULL DEFAULT 'regular',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Disjoint specialization subtable A: Membership Holder
CREATE TABLE membership_holders (
    customer_id INT PRIMARY KEY,
    membership_tier ENUM('silver', 'gold', 'platinum') NOT NULL DEFAULT 'silver',
    member_since DATE NOT NULL,
    discount_pct DECIMAL(5,2) NOT NULL DEFAULT 5.00 CHECK (discount_pct BETWEEN 0 AND 50),
    CONSTRAINT fk_member_customer FOREIGN KEY (customer_id)
        REFERENCES customers(customer_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Disjoint specialization subtable B: Regular Customer
CREATE TABLE regular_customers (
    customer_id INT PRIMARY KEY,
    signup_source VARCHAR(80) DEFAULT 'Web Registration',
    notes VARCHAR(255) DEFAULT NULL,
    CONSTRAINT fk_regular_customer FOREIGN KEY (customer_id)
        REFERENCES customers(customer_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Multivalued attribute: Customer.diet_restriction
CREATE TABLE customer_diet_restrictions (
    customer_id INT NOT NULL,
    restriction_id INT NOT NULL,
    PRIMARY KEY (customer_id, restriction_id),
    CONSTRAINT fk_cdr_customer FOREIGN KEY (customer_id)
        REFERENCES customers(customer_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_cdr_restriction FOREIGN KEY (restriction_id)
        REFERENCES diet_restrictions(restriction_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 4. AUTHENTICATION & SESSIONS (Role-based: customer, manager, staff)
-- =============================================================================

CREATE TABLE users (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(160) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    role ENUM('customer', 'manager', 'staff') NOT NULL DEFAULT 'customer',
    customer_id INT DEFAULT NULL,
    restaurant_id INT DEFAULT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_user_customer FOREIGN KEY (customer_id)
        REFERENCES customers(customer_id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_user_restaurant FOREIGN KEY (restaurant_id)
        REFERENCES restaurants(restaurant_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE user_sessions (
    token VARCHAR(128) PRIMARY KEY,
    user_id INT NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_session_user FOREIGN KEY (user_id)
        REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 5. MEAL PLANS & SUBSCRIPTIONS
-- =============================================================================

CREATE TABLE meal_plans (
    plan_id INT AUTO_INCREMENT PRIMARY KEY,
    restaurant_id INT NOT NULL,
    plan_name VARCHAR(120) NOT NULL,
    meals_per_month INT NOT NULL CHECK (meals_per_month > 0),
    monthly_price DECIMAL(10,2) NOT NULL CHECK (monthly_price >= 0),
    meal_slots VARCHAR(120) NOT NULL DEFAULT 'Breakfast, Lunch, Dinner',
    description VARCHAR(300) DEFAULT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_plan_restaurant FOREIGN KEY (restaurant_id)
        REFERENCES restaurants(restaurant_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Note: total_spent and remaining_budget are DERIVED, NOT stored!
CREATE TABLE subscriptions (
    subscription_id INT AUTO_INCREMENT PRIMARY KEY,
    customer_id INT NOT NULL,
    plan_id INT NOT NULL,
    status ENUM('pending', 'active', 'paused', 'cancelled', 'expired') NOT NULL DEFAULT 'pending',
    month_year CHAR(7) NOT NULL COMMENT 'Format YYYY-MM',
    monthly_budget DECIMAL(10,2) NOT NULL DEFAULT 0.00 CHECK (monthly_budget >= 0),
    carried_fwd_credit DECIMAL(10,2) NOT NULL DEFAULT 0.00 CHECK (carried_fwd_credit >= 0),
    preferred_schedule VARCHAR(160) DEFAULT 'Mon-Sun • Lunch & Dinner',
    -- Enforces Business Rule #3: max one active subscription per customer+plan+month
    active_unique_key VARCHAR(120) AS (
        CASE WHEN status = 'active' THEN CONCAT(customer_id, ':', plan_id, ':', month_year) ELSE NULL END
    ) STORED,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_active_sub_month_plan (active_unique_key),
    CONSTRAINT fk_sub_customer FOREIGN KEY (customer_id)
        REFERENCES customers(customer_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_sub_plan FOREIGN KEY (plan_id)
        REFERENCES meal_plans(plan_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 6. MEAL ITEMS (Overlapping specialization flags) & RECIPES
-- =============================================================================

CREATE TABLE meal_items (
    item_id INT AUTO_INCREMENT PRIMARY KEY,
    restaurant_id INT NOT NULL,
    item_name VARCHAR(120) NOT NULL,
    category ENUM('Seafood', 'Vegetarian', 'BBQ / Meat') NOT NULL,
    description VARCHAR(260) NOT NULL,
    availability_status ENUM('available', 'limited', 'unavailable') NOT NULL DEFAULT 'available',
    calories INT NOT NULL CHECK (calories > 0),
    price DECIMAL(10,2) NOT NULL CHECK (price >= 0),
    image_url VARCHAR(255) DEFAULT NULL,
    highlight_1 VARCHAR(40) DEFAULT 'Fresh Daily',
    highlight_2 VARCHAR(40) DEFAULT 'Balanced',
    highlight_3 VARCHAR(40) DEFAULT 'Chef Special',
    -- Overlapping specialization flags (an item may satisfy multiple dietary tags)
    is_vegetarian TINYINT(1) NOT NULL DEFAULT 0,
    is_non_veg TINYINT(1) NOT NULL DEFAULT 0,
    is_gluten_free TINYINT(1) NOT NULL DEFAULT 0,
    is_keto TINYINT(1) NOT NULL DEFAULT 0,
    is_lactose_free TINYINT(1) NOT NULL DEFAULT 0,
    protein_g INT NOT NULL DEFAULT 0,
    carbs_g INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_item_restaurant FOREIGN KEY (restaurant_id)
        REFERENCES restaurants(restaurant_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE meal_item_ingredients (
    item_id INT NOT NULL,
    ingredient_id INT NOT NULL,
    qty_per_portion DECIMAL(10,2) NOT NULL CHECK (qty_per_portion > 0),
    PRIMARY KEY (item_id, ingredient_id),
    CONSTRAINT fk_mii_item FOREIGN KEY (item_id)
        REFERENCES meal_items(item_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_mii_ingredient FOREIGN KEY (ingredient_id)
        REFERENCES ingredients(ingredient_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 7. WEAK ENTITIES: DAILY MENU, MENU ENTRY, MEAL BOOKING
-- =============================================================================

-- Weak Entity: Daily Menu (at most one per restaurant per date)
CREATE TABLE daily_menus (
    restaurant_id INT NOT NULL,
    menu_date DATE NOT NULL,
    modify_cutoff_time DATETIME NOT NULL,
    booking_cutoff_time DATETIME NOT NULL,
    notes VARCHAR(255) DEFAULT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (restaurant_id, menu_date),
    CONSTRAINT fk_dmenu_restaurant FOREIGN KEY (restaurant_id)
        REFERENCES restaurants(restaurant_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Weak Entity: Menu Entry (numbered sequentially within a Daily Menu)
CREATE TABLE menu_entries (
    restaurant_id INT NOT NULL,
    menu_date DATE NOT NULL,
    entry_no INT NOT NULL,
    item_id INT NOT NULL,
    meal_slot ENUM('Breakfast', 'Lunch', 'Dinner', 'Snacks') NOT NULL,
    available_qty INT NOT NULL CHECK (available_qty >= 0),
    price_on_day DECIMAL(10,2) NOT NULL CHECK (price_on_day >= 0),
    PRIMARY KEY (restaurant_id, menu_date, entry_no),
    CONSTRAINT fk_mentry_daily_menu FOREIGN KEY (restaurant_id, menu_date)
        REFERENCES daily_menus(restaurant_id, menu_date) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_mentry_item FOREIGN KEY (item_id)
        REFERENCES meal_items(item_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Weak Entity: Meal Booking
CREATE TABLE meal_bookings (
    restaurant_id INT NOT NULL,
    menu_date DATE NOT NULL,
    entry_no INT NOT NULL,
    booking_no INT NOT NULL,
    subscription_id INT NOT NULL,
    meal_cost DECIMAL(10,2) NOT NULL CHECK (meal_cost >= 0),
    status ENUM('booked', 'modified', 'cancelled', 'delivered', 'missed') NOT NULL DEFAULT 'booked',
    booking_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    modification_time DATETIME DEFAULT NULL,
    quantity INT NOT NULL DEFAULT 1 CHECK (quantity > 0),
    portion_size ENUM('small', 'regular', 'large') NOT NULL DEFAULT 'regular',
    special_request VARCHAR(255) DEFAULT NULL,
    substitution_note VARCHAR(255) DEFAULT NULL,
    allergen_acknowledged TINYINT(1) NOT NULL DEFAULT 0,
    customer_delivery_status ENUM('pending', 'delivered') NOT NULL DEFAULT 'pending',
    delivered_marked_at DATETIME DEFAULT NULL,
    consumption_status ENUM('unconsumed', 'consumed') NOT NULL DEFAULT 'unconsumed',
    consumed_at DATETIME DEFAULT NULL,
    PRIMARY KEY (restaurant_id, menu_date, entry_no, booking_no),
    CONSTRAINT fk_booking_entry FOREIGN KEY (restaurant_id, menu_date, entry_no)
        REFERENCES menu_entries(restaurant_id, menu_date, entry_no) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_booking_subscription FOREIGN KEY (subscription_id)
        REFERENCES subscriptions(subscription_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE meal_bookings
ADD COLUMN prep_status ENUM('pending','ready','completed') NOT NULL DEFAULT 'pending';

-- =============================================================================
-- 8. DELIVERY RECORDS (At most one delivery record per booked meal)
-- =============================================================================

CREATE TABLE delivery_records (
    record_id INT AUTO_INCREMENT PRIMARY KEY,
    restaurant_id INT NOT NULL,
    menu_date DATE NOT NULL,
    entry_no INT NOT NULL,
    booking_no INT NOT NULL,
    delivered_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actual_cost DECIMAL(10,2) NOT NULL CHECK (actual_cost >= 0),
    confirmation_status ENUM('delivered', 'collected', 'missed', 'partial') NOT NULL DEFAULT 'delivered',
    qty_received INT NOT NULL DEFAULT 0 CHECK (qty_received >= 0),
    substitution_applied VARCHAR(255) DEFAULT NULL,
    notes VARCHAR(255) DEFAULT NULL,
    confirmed_by_user_id INT DEFAULT NULL,
    UNIQUE KEY uq_one_delivery_per_booking (restaurant_id, menu_date, entry_no, booking_no),
    CONSTRAINT fk_delivery_booking FOREIGN KEY (restaurant_id, menu_date, entry_no, booking_no)
        REFERENCES meal_bookings(restaurant_id, menu_date, entry_no, booking_no) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_delivery_confirmer FOREIGN KEY (confirmed_by_user_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 9. M:N RELATIONSHIPS
--    - Restaurant prepares Meal Item (wasted_qty is DERIVED, NOT stored!)
--    - Customer prefers Meal Item
--    - Meal Item contains Allergen
--    - Customer is allergic to Allergen
-- =============================================================================

CREATE TABLE meal_preparations (
    restaurant_id INT NOT NULL,
    item_id INT NOT NULL,
    prep_date DATE NOT NULL,
    meal_slot ENUM('Breakfast', 'Lunch', 'Dinner', 'Snacks') NOT NULL DEFAULT 'Lunch',
    prep_mode ENUM('batch', 'cook_to_order', 'hybrid') NOT NULL DEFAULT 'batch',
    forecast_qty INT NOT NULL DEFAULT 0 CHECK (forecast_qty >= 0),
    prepared_qty INT NOT NULL DEFAULT 0 CHECK (prepared_qty >= 0),
    served_qty INT NOT NULL DEFAULT 0 CHECK (served_qty >= 0),
    actual_qty INT NOT NULL DEFAULT 0 CHECK (actual_qty >= 0),
    leftover_qty INT NOT NULL DEFAULT 0 CHECK (leftover_qty >= 0),
    prep_status ENUM('pending', 'in_progress', 'ready', 'completed') NOT NULL DEFAULT 'pending',
    notes VARCHAR(255) DEFAULT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (restaurant_id, item_id, prep_date, meal_slot),
    CONSTRAINT fk_prep_restaurant FOREIGN KEY (restaurant_id)
        REFERENCES restaurants(restaurant_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_prep_item FOREIGN KEY (item_id)
        REFERENCES meal_items(item_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE customer_meal_preferences (
    customer_id INT NOT NULL,
    item_id INT NOT NULL,
    preference_type ENUM('favorite', 'preferred', 'avoid') NOT NULL DEFAULT 'preferred',
    portion_preference ENUM('small', 'regular', 'large') NOT NULL DEFAULT 'regular',
    notes VARCHAR(200) DEFAULT NULL,
    PRIMARY KEY (customer_id, item_id),
    CONSTRAINT fk_cmp_customer FOREIGN KEY (customer_id)
        REFERENCES customers(customer_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_cmp_item FOREIGN KEY (item_id)
        REFERENCES meal_items(item_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE meal_item_allergens (
    item_id INT NOT NULL,
    allergen_id INT NOT NULL,
    PRIMARY KEY (item_id, allergen_id),
    CONSTRAINT fk_mia_item FOREIGN KEY (item_id)
        REFERENCES meal_items(item_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_mia_allergen FOREIGN KEY (allergen_id)
        REFERENCES allergens(allergen_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE customer_allergies (
    customer_id INT NOT NULL,
    allergen_id INT NOT NULL,
    severity ENUM('mild', 'moderate', 'severe') NOT NULL DEFAULT 'moderate',
    PRIMARY KEY (customer_id, allergen_id),
    CONSTRAINT fk_ca_customer FOREIGN KEY (customer_id)
        REFERENCES customers(customer_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_ca_allergen FOREIGN KEY (allergen_id)
        REFERENCES allergens(allergen_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 10. INVOICES, PAYMENTS, ADJUSTMENTS (Balances & totals are DERIVED!)
-- =============================================================================

CREATE TABLE invoices (
    invoice_id INT AUTO_INCREMENT PRIMARY KEY,
    subscription_id INT NOT NULL,
    billing_month CHAR(7) NOT NULL COMMENT 'Format YYYY-MM',
    issued_date DATE NOT NULL,
    due_date DATE NOT NULL,
    status ENUM('unpaid', 'partial', 'paid') NOT NULL DEFAULT 'unpaid',
    notes VARCHAR(255) DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_one_invoice_per_sub_month (subscription_id, billing_month),
    CONSTRAINT fk_invoice_sub FOREIGN KEY (subscription_id)
        REFERENCES subscriptions(subscription_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE payments (
    payment_id INT AUTO_INCREMENT PRIMARY KEY,
    invoice_id INT NOT NULL,
    amount DECIMAL(10,2) NOT NULL CHECK (amount > 0),
    payment_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    payment_method ENUM('card', 'bank_transfer', 'mobile_banking', 'cash') NOT NULL DEFAULT 'card',
    transaction_ref VARCHAR(80) NOT NULL,
    receipt_no VARCHAR(60) NOT NULL UNIQUE,
    notes VARCHAR(255) DEFAULT NULL,
    verification_status ENUM('paid', 'unpaid') NOT NULL DEFAULT 'paid',
    verified_by_user_id INT DEFAULT NULL,
    verified_at DATETIME DEFAULT NULL,
    verification_note VARCHAR(255) DEFAULT NULL,
    CONSTRAINT fk_payment_invoice FOREIGN KEY (invoice_id)
        REFERENCES invoices(invoice_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE payment_transactions (
    transaction_id INT AUTO_INCREMENT PRIMARY KEY,
    invoice_no VARCHAR(40) NOT NULL UNIQUE,
    customer_id INT NOT NULL,
    restaurant_id INT DEFAULT NULL,
    transaction_type ENUM('meal_plan', 'cart') NOT NULL,
    subscription_id INT DEFAULT NULL,
    billing_month CHAR(7) NOT NULL,
    amount DECIMAL(10,2) NOT NULL CHECK (amount >= 0),
    payment_method ENUM('card', 'bank_transfer', 'mobile_banking', 'cash') NOT NULL DEFAULT 'mobile_banking',
    payment_status ENUM('paid', 'unpaid', 'pending', 'failed') NOT NULL DEFAULT 'paid',
    transaction_ref VARCHAR(80) NOT NULL,
    receipt_no VARCHAR(60) NOT NULL UNIQUE,
    items_summary TEXT DEFAULT NULL,
    scheduled_date DATE DEFAULT NULL,
    notes VARCHAR(255) DEFAULT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    verified_by_user_id INT DEFAULT NULL,
    verified_at DATETIME DEFAULT NULL,
    verification_note VARCHAR(255) DEFAULT NULL,
    CONSTRAINT fk_pt_customer FOREIGN KEY (customer_id) REFERENCES customers(customer_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_pt_restaurant FOREIGN KEY (restaurant_id) REFERENCES restaurants(restaurant_id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_pt_sub FOREIGN KEY (subscription_id) REFERENCES subscriptions(subscription_id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_pt_verifier FOREIGN KEY (verified_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE cart_items (
    cart_item_id INT AUTO_INCREMENT PRIMARY KEY,
    customer_id INT NOT NULL,
    item_id INT NOT NULL,
    restaurant_id INT NOT NULL,
    selected_date DATE NOT NULL,
    quantity INT NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit_price DECIMAL(10,2) NOT NULL CHECK (unit_price >= 0),
    calories INT NOT NULL DEFAULT 0,
    status ENUM('in_cart', 'paid', 'removed') NOT NULL DEFAULT 'in_cart',
    transaction_id INT DEFAULT NULL,
    customer_delivery_status ENUM('pending', 'delivered') NOT NULL DEFAULT 'pending',
    delivered_marked_at DATETIME DEFAULT NULL,
    consumption_status ENUM('unconsumed', 'consumed') NOT NULL DEFAULT 'unconsumed',
    consumed_at DATETIME DEFAULT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_ci_customer FOREIGN KEY (customer_id) REFERENCES customers(customer_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_ci_item FOREIGN KEY (item_id) REFERENCES meal_items(item_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_ci_rest FOREIGN KEY (restaurant_id) REFERENCES restaurants(restaurant_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_ci_txn FOREIGN KEY (transaction_id) REFERENCES payment_transactions(transaction_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE payment_status_logs (
    log_id INT AUTO_INCREMENT PRIMARY KEY,
    source_type ENUM('payment_transaction', 'invoice_payment') NOT NULL,
    source_id INT NOT NULL,
    old_status VARCHAR(30) NOT NULL,
    new_status VARCHAR(30) NOT NULL,
    reason VARCHAR(255) DEFAULT NULL,
    changed_by_user_id INT NOT NULL,
    changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_psl_user FOREIGN KEY (changed_by_user_id) REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE booking_adjustments (
    adjustment_id INT AUTO_INCREMENT PRIMARY KEY,
    subscription_id INT NOT NULL,
    restaurant_id INT DEFAULT NULL,
    menu_date DATE DEFAULT NULL,
    entry_no INT DEFAULT NULL,
    booking_no INT DEFAULT NULL,
    billing_month CHAR(7) NOT NULL,
    adjustment_type ENUM('credit', 'discount', 'substitution', 'penalty', 'carry_forward', 'refund') NOT NULL,
    amount DECIMAL(10,2) NOT NULL COMMENT 'Negative reduces invoice, positive increases invoice',
    reason VARCHAR(255) NOT NULL,
    created_by_user_id INT DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_adj_sub FOREIGN KEY (subscription_id)
        REFERENCES subscriptions(subscription_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_adj_booking FOREIGN KEY (restaurant_id, menu_date, entry_no, booking_no)
        REFERENCES meal_bookings(restaurant_id, menu_date, entry_no, booking_no) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_adj_user FOREIGN KEY (created_by_user_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 11. FEEDBACK, MEAL ISSUES & NOTIFICATIONS
-- =============================================================================

CREATE TABLE feedback (
    feedback_id INT AUTO_INCREMENT PRIMARY KEY,
    record_id INT NOT NULL UNIQUE COMMENT 'At most one feedback per delivery record',
    customer_id INT NOT NULL,
    rating TINYINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    taste_rating TINYINT NOT NULL CHECK (taste_rating BETWEEN 1 AND 5),
    freshness_rating TINYINT NOT NULL CHECK (freshness_rating BETWEEN 1 AND 5),
    portion_rating TINYINT NOT NULL CHECK (portion_rating BETWEEN 1 AND 5),
    complaint_type ENUM('none', 'poor_quality', 'incorrect_item', 'missing_item', 'insufficient_portion', 'other') NOT NULL DEFAULT 'none',
    comment VARCHAR(500) DEFAULT NULL,
    restaurant_response VARCHAR(500) DEFAULT NULL,
    responded_at DATETIME DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_feedback_delivery FOREIGN KEY (record_id)
        REFERENCES delivery_records(record_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_feedback_customer FOREIGN KEY (customer_id)
        REFERENCES customers(customer_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE meal_issues (
    issue_id INT AUTO_INCREMENT PRIMARY KEY,
    restaurant_id INT NOT NULL,
    menu_date DATE NOT NULL,
    entry_no INT NOT NULL,
    booking_no INT NOT NULL,
    reported_by_user_id INT DEFAULT NULL,
    issue_type ENUM('missing_item', 'incorrect_item', 'poor_quality', 'late_delivery', 'allergy_concern', 'portion_issue') NOT NULL,
    description VARCHAR(400) NOT NULL,
    resolution_status ENUM('open', 'investigating', 'resolved') NOT NULL DEFAULT 'open',
    resolution_note VARCHAR(300) DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_issue_booking FOREIGN KEY (restaurant_id, menu_date, entry_no, booking_no)
        REFERENCES meal_bookings(restaurant_id, menu_date, entry_no, booking_no) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_issue_user FOREIGN KEY (reported_by_user_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notifications (
    notification_id INT AUTO_INCREMENT PRIMARY KEY,
    customer_id INT DEFAULT NULL,
    user_id INT DEFAULT NULL,
    category ENUM('budget', 'menu_change', 'payment', 'allergen', 'booking', 'feedback') NOT NULL,
    title VARCHAR(140) NOT NULL,
    message VARCHAR(400) NOT NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notif_customer FOREIGN KEY (customer_id)
        REFERENCES customers(customer_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_notif_user FOREIGN KEY (user_id)
        REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- 12. DERIVED VIEWS (Inspectable directly in phpMyAdmin!)
-- =============================================================================

-- Derived: total_spent, remaining_budget, budget_pct (only delivered/collected/partial meals charged)
CREATE VIEW v_subscription_financials AS
SELECT
    s.subscription_id,
    s.customer_id,
    c.name AS customer_name,
    s.plan_id,
    mp.plan_name,
    mp.restaurant_id,
    r.restaurant_name,
    mp.meals_per_month,
    mp.monthly_price,
    s.status,
    s.month_year,
    s.monthly_budget,
    s.carried_fwd_credit,
    s.preferred_schedule,
    COALESCE(b_stats.active_booked_qty, 0) AS meals_booked,
    COALESCE(b_stats.cancelled_count, 0) AS meals_cancelled,
    COALESCE(b_stats.estimated_booked_cost, 0.00) AS estimated_cost,
    COALESCE(d_stats.delivered_qty, 0) AS meals_delivered,
    COALESCE(d_stats.total_spent, 0.00) AS total_spent,
    ROUND(s.monthly_budget + s.carried_fwd_credit - COALESCE(d_stats.total_spent, 0.00), 2) AS remaining_budget,
    CASE
        WHEN (s.monthly_budget + s.carried_fwd_credit) > 0
        THEN ROUND((COALESCE(d_stats.total_spent, 0.00) / (s.monthly_budget + s.carried_fwd_credit)) * 100, 1)
        ELSE 0.0
    END AS budget_used_pct
FROM subscriptions s
JOIN customers c ON c.customer_id = s.customer_id
JOIN meal_plans mp ON mp.plan_id = s.plan_id
JOIN restaurants r ON r.restaurant_id = mp.restaurant_id
LEFT JOIN (
    SELECT
        subscription_id,
        SUM(CASE WHEN status <> 'cancelled' THEN quantity ELSE 0 END) AS active_booked_qty,
        SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_count,
        SUM(CASE WHEN status <> 'cancelled' THEN meal_cost ELSE 0 END) AS estimated_booked_cost
    FROM meal_bookings
    GROUP BY subscription_id
) b_stats ON b_stats.subscription_id = s.subscription_id
LEFT JOIN (
    SELECT
        mb.subscription_id,
        SUM(CASE WHEN dr.confirmation_status IN ('delivered', 'collected', 'partial') THEN dr.qty_received ELSE 0 END) AS delivered_qty,
        SUM(CASE WHEN dr.confirmation_status IN ('delivered', 'collected', 'partial') THEN dr.actual_cost ELSE 0 END) AS total_spent
    FROM delivery_records dr
    JOIN meal_bookings mb
      ON mb.restaurant_id = dr.restaurant_id
     AND mb.menu_date = dr.menu_date
     AND mb.entry_no = dr.entry_no
     AND mb.booking_no = dr.booking_no
    GROUP BY mb.subscription_id
) d_stats ON d_stats.subscription_id = s.subscription_id;

-- Derived: invoice_total, total_paid, outstanding_balance
CREATE VIEW v_invoice_balances AS
SELECT
    i.invoice_id,
    i.subscription_id,
    s.customer_id,
    c.name AS customer_name,
    c.email AS customer_email,
    mp.plan_id,
    mp.plan_name,
    mp.restaurant_id,
    r.restaurant_name,
    i.billing_month,
    i.issued_date,
    i.due_date,
    i.status,
    i.notes,
    COALESCE(d.meal_charges, 0.00) AS meal_charges,
    COALESCE(a.adjustments_total, 0.00) AS adjustments_total,
    s.carried_fwd_credit AS credit_applied,
    GREATEST(ROUND(COALESCE(d.meal_charges, 0.00) + COALESCE(a.adjustments_total, 0.00) - s.carried_fwd_credit, 2), 0.00) AS invoice_total,
    COALESCE(p.total_paid, 0.00) AS total_paid,
    GREATEST(
        ROUND(
            GREATEST(COALESCE(d.meal_charges, 0.00) + COALESCE(a.adjustments_total, 0.00) - s.carried_fwd_credit, 0.00)
            - COALESCE(p.total_paid, 0.00),
            2
        ),
        0.00
    ) AS outstanding_balance
FROM invoices i
JOIN subscriptions s ON s.subscription_id = i.subscription_id
JOIN customers c ON c.customer_id = s.customer_id
JOIN meal_plans mp ON mp.plan_id = s.plan_id
JOIN restaurants r ON r.restaurant_id = mp.restaurant_id
LEFT JOIN (
    SELECT
        mb.subscription_id,
        DATE_FORMAT(mb.menu_date, '%Y-%m') AS month_key,
        SUM(CASE WHEN dr.confirmation_status IN ('delivered', 'collected', 'partial') THEN dr.actual_cost ELSE 0 END) AS meal_charges
    FROM delivery_records dr
    JOIN meal_bookings mb
      ON mb.restaurant_id = dr.restaurant_id
     AND mb.menu_date = dr.menu_date
     AND mb.entry_no = dr.entry_no
     AND mb.booking_no = dr.booking_no
    GROUP BY mb.subscription_id, DATE_FORMAT(mb.menu_date, '%Y-%m')
) d ON d.subscription_id = i.subscription_id AND d.month_key = i.billing_month
LEFT JOIN (
    SELECT
        subscription_id,
        billing_month,
        SUM(amount) AS adjustments_total
    FROM booking_adjustments
    GROUP BY subscription_id, billing_month
) a ON a.subscription_id = i.subscription_id AND a.billing_month = i.billing_month
LEFT JOIN (
    SELECT invoice_id, SUM(amount) AS total_paid
    FROM payments
    WHERE verification_status = 'paid'
    GROUP BY invoice_id
) p ON p.invoice_id = i.invoice_id;

-- Derived: wasted_qty = prepared_qty - actual_qty
CREATE VIEW v_meal_preparation_summary AS
SELECT
    p.restaurant_id,
    r.restaurant_name,
    p.item_id,
    mi.item_name,
    mi.category,
    p.prep_date,
    p.meal_slot,
    p.prep_mode,
    p.forecast_qty,
    p.prepared_qty,
    p.served_qty,
    p.actual_qty,
    p.leftover_qty,
    (p.prepared_qty - p.actual_qty) AS wasted_qty,
    p.prep_status,
    p.notes,
    p.updated_at
FROM meal_preparations p
JOIN restaurants r ON r.restaurant_id = p.restaurant_id
JOIN meal_items mi ON mi.item_id = p.item_id;

-- Derived: Dish quality statistics for monthly reports
CREATE VIEW v_dish_quality_stats AS
SELECT
    mi.item_id,
    mi.restaurant_id,
    mi.item_name,
    mi.category,
    DATE_FORMAT(mb.menu_date, '%Y-%m') AS report_month,
    COUNT(DISTINCT dr.record_id) AS total_deliveries,
    COUNT(DISTINCT f.feedback_id) AS total_reviews,
    ROUND(AVG(f.rating), 2) AS avg_rating,
    ROUND(AVG(f.taste_rating), 2) AS avg_taste,
    ROUND(AVG(f.freshness_rating), 2) AS avg_freshness,
    ROUND(AVG(f.portion_rating), 2) AS avg_portion,
    SUM(CASE WHEN f.complaint_type IS NOT NULL AND f.complaint_type <> 'none' THEN 1 ELSE 0 END) AS complaint_count
FROM meal_items mi
JOIN menu_entries me ON me.item_id = mi.item_id
JOIN meal_bookings mb
  ON mb.restaurant_id = me.restaurant_id
 AND mb.menu_date = me.menu_date
 AND mb.entry_no = me.entry_no
LEFT JOIN delivery_records dr
  ON dr.restaurant_id = mb.restaurant_id
 AND dr.menu_date = mb.menu_date
 AND dr.entry_no = mb.entry_no
 AND dr.booking_no = mb.booking_no
LEFT JOIN feedback f ON f.record_id = dr.record_id
GROUP BY mi.item_id, mi.restaurant_id, mi.item_name, mi.category, DATE_FORMAT(mb.menu_date, '%Y-%m');

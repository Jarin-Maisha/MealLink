-- =============================================================================
-- MealLink Sample Seed Data (December 2026 & November 2026 history)
-- Currency: Bangladeshi Taka (৳ / BDT)
-- Original Bangladeshi Restaurants & Dishes
-- Demo Login Credentials:
--   Customer (Gold Member):   amina@meallink.edu        / customer123
--   Customer (Silver Member): rafiq@meallink.edu        / customer123
--   Customer (Regular):       nadia@meallink.edu        / customer123
--   Restaurant Manager:       manager@meallink.edu      / manager123
--   Restaurant Staff:         staff@meallink.edu        / staff123
-- =============================================================================

USE meallink_db;

-- 1. Lookup: Diet Restrictions
INSERT INTO diet_restrictions (restriction_id, name, description) VALUES
(1, 'Vegetarian', 'No meat, poultry, or seafood'),
(2, 'Gluten-Free', 'Excludes wheat, barley, and rye'),
(3, 'Keto', 'Low-carbohydrate, high-fat dietary plan'),
(4, 'Lactose-Free', 'Excludes milk and dairy lactose'),
(5, 'Halal', 'Prepared in accordance with halal guidelines'),
(6, 'Low-Sodium', 'Reduced salt preparation');

-- 2. Lookup: Allergens
INSERT INTO allergens (allergen_id, name, severity_note) VALUES
(1, 'Shellfish', 'Bagda prawn, chingri, crab — high anaphylaxis risk'),
(2, 'Fish', 'Finfish such as ilish, rui, rupchanda'),
(3, 'Gluten', 'Wheat flour, luchi, paratha, naan'),
(4, 'Dairy', 'Milk, ghee, butter, paneer, yogurt'),
(5, 'Tree Nuts', 'Almonds, cashews, korma paste'),
(6, 'Soy', 'Soy sauce and soy glaze'),
(7, 'Sesame', 'Sesame oil, seeds, mustard-seed blends');

-- 3. Lookup: Ingredients
INSERT INTO ingredients (ingredient_id, name, unit) VALUES
(1, 'Hilsa (Ilish) Steak', 'g'),
(2, 'Bagda Prawn (Chingri)', 'g'),
(3, 'Rupchanda Fish', 'g'),
(4, 'Chinigura Rice', 'g'),
(5, 'Miniket Rice', 'g'),
(6, 'Coconut Milk', 'ml'),
(7, 'Mustard Paste (Shorshe)', 'g'),
(8, 'Ghee', 'g'),
(9, 'Moong Dal', 'g'),
(10, 'Chana (Chickpeas)', 'g'),
(11, 'Begun (Eggplant)', 'g'),
(12, 'Wheat Flour (Atta)', 'g'),
(13, 'Garam Masala', 'g'),
(14, 'Tomato & Onion Base', 'g'),
(15, 'Beef Chuck (Kala Bhuna)', 'g'),
(16, 'Deshi Chicken', 'g'),
(17, 'Paneer', 'g'),
(18, 'Baby Potato', 'g');

-- 4. Restaurants (Original Bangladeshi campus & city kitchens)
INSERT INTO restaurants (restaurant_id, restaurant_name, location, contact, description, specialty_category) VALUES
(1, 'Padma Catch Kitchen', 'Dhanmondi Road 27, Dhaka', '+880 1711-204010', 'Fresh river ilish, creamy chingri curries, and homestyle hostel meal boxes delivered warm.', 'Seafood'),
(2, 'Shobuj Bangla Bistro', 'Banani Block E, Dhaka', '+880 1711-204020', 'Comforting niramish khichuri, seasonal bhuna bowls, and fresh Bangladeshi vegetarian plates.', 'Vegetarian'),
(3, 'Dhakaiya Angar Grill', 'Uttara Sector 7, Dhaka', '+880 1711-204030', 'Slow-cooked kala bhuna, charcoal chicken tikka, and hearty Old-Dhaka inspired dinners.', 'BBQ / Meat');

-- 5. Customers (Disjoint specialization)
INSERT INTO customers (customer_id, name, address, phone, email, calorie_limit, customer_type) VALUES
(1, 'Amina Rahman', 'Rokeya Hall, Room 304, Dhaka', '+880 1812-334455', 'amina@meallink.edu', 2100, 'membership_holder'),
(2, 'Rafiqul Islam', 'Fazlul Huq Dorm, Room 118, Dhaka', '+880 1812-556677', 'rafiq@meallink.edu', 1950, 'membership_holder'),
(3, 'Nadia Chowdhury', 'Banani Student Residence, Room 412', '+880 1812-778899', 'nadia@meallink.edu', 2200, 'regular');

INSERT INTO membership_holders (customer_id, membership_tier, member_since, discount_pct) VALUES
(1, 'gold', '2026-09-01', 10.00),
(2, 'silver', '2026-10-15', 5.00);

INSERT INTO regular_customers (customer_id, signup_source, notes) VALUES
(3, 'Campus Orientation Fair', 'Prefers flexible dinner schedules');

-- Multivalued attribute: diet restrictions
INSERT INTO customer_diet_restrictions (customer_id, restriction_id) VALUES
(1, 5), -- Amina: Halal
(2, 1), -- Rafiq: Vegetarian
(2, 4), -- Rafiq: Lactose-Free
(3, 5); -- Nadia: Halal

-- Customer Allergies
INSERT INTO customer_allergies (customer_id, allergen_id, severity) VALUES
(1, 1, 'severe'),   -- Amina allergic to Shellfish (triggers warning on Chingri Malai Curry!)
(2, 5, 'moderate'), -- Rafiq allergic to Tree Nuts (triggers warning on Chana Masala & Luchi!)
(3, 7, 'mild');     -- Nadia allergic to Sesame

-- 6. Users (Role-based authentication)
INSERT INTO users (user_id, email, password_hash, full_name, role, customer_id, restaurant_id, is_active) VALUES
(1, 'amina@meallink.edu', 'pbkdf2_sha256$120000$meallinkcustsalt$5f8111eaaf1abf3f3e631f0184e445472329026739ef4e214556d260975ed1de', 'Amina Rahman', 'customer', 1, NULL, 1),
(2, 'rafiq@meallink.edu', 'pbkdf2_sha256$120000$meallinkcustsalt$5f8111eaaf1abf3f3e631f0184e445472329026739ef4e214556d260975ed1de', 'Rafiqul Islam', 'customer', 2, NULL, 1),
(3, 'nadia@meallink.edu', 'pbkdf2_sha256$120000$meallinkcustsalt$5f8111eaaf1abf3f3e631f0184e445472329026739ef4e214556d260975ed1de', 'Nadia Chowdhury', 'customer', 3, NULL, 1),
(4, 'manager@meallink.edu', 'pbkdf2_sha256$120000$meallinkmgrsalt1$c30773c6e87e5ab0191786771f3d6d8e84d5633b9b027bed7186d89373226c59', 'Tariq Hossain', 'manager', NULL, 1, 1),
(5, 'staff@meallink.edu', 'pbkdf2_sha256$120000$meallinkstfsalt1$e85781cc48cb5a8fc86ddb5c077f3e72f2cd295bbe8ea7dadac3b16a16eca11a', 'Sadia Karin', 'staff', NULL, 1, 1),
(6, 'shobuj.manager@meallink.edu', 'pbkdf2_sha256$120000$meallinkmgrsalt1$c30773c6e87e5ab0191786771f3d6d8e84d5633b9b027bed7186d89373226c59', 'Farhana Akter', 'manager', NULL, 2, 1),
(7, 'angar.manager@meallink.edu', 'pbkdf2_sha256$120000$meallinkmgrsalt1$c30773c6e87e5ab0191786771f3d6d8e84d5633b9b027bed7186d89373226c59', 'Kamrul Hasan', 'manager', NULL, 3, 1);

-- 7. Meal Plans (BDT / ৳)
INSERT INTO meal_plans (plan_id, restaurant_id, plan_name, meals_per_month, monthly_price, meal_slots, description, is_active) VALUES
(1, 1, 'Padma Classic 30', 30, 6800.00, 'Breakfast, Lunch, Dinner', 'One chef-prepared ilish, chingri, or homestyle rice meal daily for a full month.', 1),
(2, 1, 'River Flex 20', 20, 4700.00, 'Lunch, Dinner, Snacks', 'Flexible weekday plan featuring river fish platters and comforting khichuri.', 1),
(3, 2, 'Shobuj Wellness 30', 30, 4950.00, 'Breakfast, Lunch, Dinner', 'Wholesome Bangladeshi vegetarian plates, dal-bhuna, and khichuri bowls.', 1),
(4, 2, 'Deshi Starter 15', 15, 2650.00, 'Lunch, Dinner', 'Light starter schedule for meat-free weekday lunches and evening snacks.', 1),
(5, 3, 'Kala Bhuna Feast 30', 30, 7400.00, 'Lunch, Dinner, Snacks', 'Rich slow-cooked beef kala bhuna, morog polao, and charcoal grill dinners.', 1),
(6, 3, 'Angar Weekday 20', 20, 5100.00, 'Lunch, Dinner', 'Hearty Old-Dhaka style protein lunches and tikka dinners for busy weekdays.', 1);

-- 8. Meal Items (Overlapping dietary specialization flags)
INSERT INTO meal_items (
    item_id, restaurant_id, item_name, category, description, availability_status, calories, price,
    image_url, highlight_1, highlight_2, highlight_3,
    is_vegetarian, is_non_veg, is_gluten_free, is_keto, is_lactose_free, protein_g, carbs_g
) VALUES
-- Padma Catch Kitchen (Seafood - #E9824B)
(1, 1, 'Bhapa Ilish Platter', 'Seafood', 'Steamed Padma hilsa fillet wrapped in fragrant mustard-green chili gravy with chinigura rice.', 'available', 560, 340.00,
 '/assets/images/honey-garlic-salmon.jpg', '560 kcal', 'Mustard Gravy', 'Gluten-Free',
 0, 1, 1, 0, 1, 38, 42),

(2, 1, 'Chingri Malai Curry', 'Seafood', 'Succulent bagda prawns simmered in velvety coconut milk curry with green chili and steamed rice.', 'available', 495, 320.00,
 '/assets/images/coconut-prawn-curry.jpg', '495 kcal', 'Coconut Milk', 'Chef Special',
 0, 1, 1, 0, 1, 34, 38),

(3, 1, 'Rupchanda Fry Bowl', 'Seafood', 'Crisp golden-spiced pomfret served over aromatic miniket rice with cucumber salad and lemon.', 'available', 510, 350.00,
 '/assets/images/seared-tuna-bowl.jpg', '510 kcal', 'Crispy Spiced', 'Balanced',
 0, 1, 1, 0, 1, 39, 40),

(4, 1, 'Sorshe Rui Khichuri', 'Seafood', 'Light breakfast portion of mustard rui fish paired with warm moong dal khichuri and pickle.', 'available', 380, 220.00,
 '/assets/images/honey-garlic-salmon.jpg', '380 kcal', 'Light Start', 'Local Fav',
 0, 1, 1, 0, 1, 26, 36),

(5, 1, 'Bhuna Khichuri & Begun', 'Vegetarian', 'Aromatic yellow bhuna khichuri topped with crisp begun bhaja, roasted potato, and salad.', 'available', 440, 180.00,
 '/assets/images/garden-harvest-bowl.jpg', '440 kcal', 'Fiber Rich', 'Vegetarian',
 1, 0, 1, 0, 1, 14, 58),

-- Shobuj Bangla Bistro (Vegetarian - #527C43)
(6, 2, 'Niramish Khichuri Bowl', 'Vegetarian', 'Comforting moong dal khichuri with seasonal Bangladeshi vegetables, crispy begun, and green herbs.', 'available', 450, 165.00,
 '/assets/images/garden-harvest-bowl.jpg', '450 kcal', 'Plant-Powered', 'Gluten-Free',
 1, 0, 1, 0, 1, 15, 60),

(7, 2, 'Chana Masala & Luchi', 'Vegetarian', 'Slow-simmered spiced chickpeas served warm with fluffy golden luchis and tangy tomato relish.', 'available', 520, 185.00,
 '/assets/images/basil-pesto-pasta.jpg', '520 kcal', 'Fresh Spices', 'Comfort Classic',
 1, 0, 0, 0, 0, 16, 66),

(8, 2, 'Chotpoti & Fuchka Cup', 'Vegetarian', 'Classic Dhaka street-style spiced chickpea cup with tamarind water, chili, and crisp shell bits.', 'available', 290, 110.00,
 '/assets/images/garden-harvest-bowl.jpg', '290 kcal', 'Light Bite', 'Lactose-Free',
 1, 0, 0, 0, 1, 10, 42),

-- Dhakaiya Angar Grill (BBQ / Meat - #925344)
(9, 3, 'Beef Kala Bhuna Box', 'BBQ / Meat', 'Chittagong-style slow-roasted spiced beef kala bhuna paired with fragrant rice and kachumber salad.', 'available', 680, 360.00,
 '/assets/images/smoky-bbq-ribs.jpg', '680 kcal', 'Slow-Cooked', 'High Protein',
 0, 1, 1, 0, 1, 48, 34),

(10, 3, 'Chicken Tikka & Naan', 'BBQ / Meat', 'Charcoal-grilled smoky chicken tikka served with butter garlic naan, mint chutney, and pickled onion.', 'available', 530, 275.00,
 '/assets/images/grilled-herb-chicken.jpg', '530 kcal', 'Charcoal Grill', 'Student Fav',
 0, 1, 0, 0, 0, 44, 38),

(11, 1, 'Morog Polao Classic', 'BBQ / Meat', 'Old-Dhaka aromatic chinigura polao with tender braised deshi chicken, ghee, and borhani garnish.', 'available', 515, 250.00,
 '/assets/images/grilled-herb-chicken.jpg', '515 kcal', '40g Protein', 'Student Fav',
 0, 1, 1, 0, 0, 40, 46),

(12, 1, 'Paneer Masala & Paratha', 'Vegetarian', 'Creamy spiced paneer simmered in rich tomato-onion masala with two flaky golden parathas.', 'available', 510, 190.00,
 '/assets/images/basil-pesto-pasta.jpg', '510 kcal', 'Meat-Free', 'Fresh Daily',
 1, 0, 0, 0, 0, 18, 54);

-- 9. Recipes (Meal Item -> Raw Ingredients for preparation forecasting)
INSERT INTO meal_item_ingredients (item_id, ingredient_id, qty_per_portion) VALUES
(1, 1, 170.00), (1, 7, 35.00), (1, 4, 140.00),
(2, 2, 160.00), (2, 6, 120.00), (2, 4, 140.00),
(3, 3, 160.00), (3, 5, 150.00), (3, 13, 10.00),
(4, 1, 95.00), (4, 7, 20.00), (4, 9, 80.00),
(5, 9, 95.00), (5, 4, 120.00), (5, 11, 90.00), (5, 18, 60.00),
(6, 9, 100.00), (6, 5, 120.00), (6, 11, 85.00), (6, 18, 55.00),
(7, 10, 120.00), (7, 12, 110.00), (7, 14, 75.00),
(8, 10, 90.00), (8, 18, 65.00),
(9, 15, 210.00), (9, 13, 18.00), (9, 5, 130.00),
(10, 16, 185.00), (10, 12, 100.00), (10, 8, 15.00),
(11, 16, 180.00), (11, 4, 145.00), (11, 8, 18.00),
(12, 17, 120.00), (12, 14, 90.00), (12, 12, 110.00);

-- 10. Meal Item Allergens (M:N)
INSERT INTO meal_item_allergens (item_id, allergen_id) VALUES
(1, 2), (1, 7), -- Bhapa Ilish: Fish, Sesame/Mustard
(2, 1), -- Chingri Malai Curry: Shellfish
(3, 2), -- Rupchanda Fry Bowl: Fish
(4, 2), (4, 7), -- Sorshe Rui Khichuri: Fish, Mustard/Sesame
(7, 3), (7, 4), (7, 5), -- Chana Masala & Luchi: Gluten, Dairy, Tree Nuts
(8, 3), -- Chotpoti & Fuchka: Gluten
(9, 6), -- Beef Kala Bhuna: Soy
(10, 3), (10, 4), -- Chicken Tikka & Naan: Gluten, Dairy
(11, 4), (11, 5), -- Morog Polao: Dairy (ghee), Tree Nuts (cashew/almond paste)
(12, 3), (12, 4); -- Paneer Masala & Paratha: Gluten, Dairy

-- 11. Customer Meal Preferences (M:N)
INSERT INTO customer_meal_preferences (customer_id, item_id, preference_type, portion_preference, notes) VALUES
(1, 1, 'favorite', 'regular', 'Extra mustard gravy and green chili'),
(1, 11, 'preferred', 'regular', 'Less ghee please'),
(1, 2, 'avoid', 'small', 'Shellfish allergy'),
(2, 6, 'favorite', 'large', 'Extra crispy begun bhaja'),
(2, 5, 'preferred', 'regular', 'Achar on the side'),
(3, 9, 'favorite', 'large', 'Extra smoky kala bhuna masala'),
(3, 10, 'preferred', 'regular', 'Mint chutney on side');

-- 12. Subscriptions (BDT / ৳)
INSERT INTO subscriptions (subscription_id, customer_id, plan_id, status, month_year, monthly_budget, carried_fwd_credit, preferred_schedule) VALUES
(1, 1, 1, 'expired', '2026-11', 2500.00, 0.00, 'Mon-Fri • Lunch & Dinner'),
(2, 1, 1, 'active', '2026-12', 1600.00, 200.00, 'Mon-Sun • Lunch & Dinner'),
(3, 2, 3, 'active', '2026-12', 3000.00, 0.00, 'Mon-Sat • Lunch'),
(4, 3, 5, 'active', '2026-12', 4500.00, 0.00, 'Mon-Sun • Dinner');

-- 13. Daily Menus (Weak Entity: restaurant_id + menu_date)
INSERT INTO daily_menus (restaurant_id, menu_date, modify_cutoff_time, booking_cutoff_time, notes) VALUES
-- Nov 2026 history
(1, '2026-11-24', '2026-11-24 09:00:00', '2026-11-24 10:00:00', 'Late autumn ilish & polao menu'),
(1, '2026-11-26', '2026-11-26 09:00:00', '2026-11-26 10:00:00', 'Rupchanda coastal specials'),
-- Dec 2026 Padma Catch Kitchen (Restaurant 1)
(1, '2026-12-03', '2026-12-03 08:30:00', '2026-12-03 10:00:00', 'Winter kickoff Padma fish tray'),
(1, '2026-12-07', '2026-12-07 08:30:00', '2026-12-07 10:00:00', 'Fresh Chandpur ilish delivery'),
(1, '2026-12-10', '2026-12-10 08:30:00', '2026-12-10 10:00:00', 'Rupchanda & paneer masala special'),
(1, '2026-12-14', '2026-12-14 08:30:00', '2026-12-14 10:00:00', 'Chef special chingri malai curry'),
(1, '2026-12-17', '2026-12-17 08:30:00', '2026-12-17 10:00:00', 'Finals week morog polao tray'),
(1, '2026-12-20', '2026-12-20 08:30:00', '2026-12-20 10:00:00', 'Sunday homestyle selection'),
(1, '2026-12-22', '2026-12-22 08:30:00', '2026-12-22 10:00:00', 'Morog polao & chingri favorites'),
(1, '2026-12-23', '2026-12-23 23:30:00', '2026-12-23 23:45:00', 'Today — evening orders open until 11:45 PM'),
(1, '2026-12-24', '2026-12-24 09:00:00', '2026-12-24 10:30:00', 'Winter Eve ilish & paratha specials'),
(1, '2026-12-25', '2026-12-25 09:00:00', '2026-12-25 10:30:00', 'Holiday morog polao feast'),
(1, '2026-12-26', '2026-12-26 09:00:00', '2026-12-26 10:30:00', 'Weekend khichuri & curry menu'),
(1, '2026-12-27', '2026-12-27 09:00:00', '2026-12-27 10:30:00', 'Sunday rupchanda & ilish'),
(1, '2026-12-28', '2026-12-28 09:00:00', '2026-12-28 10:30:00', 'Fresh river catch Monday'),
(1, '2026-12-29', '2026-12-29 09:00:00', '2026-12-29 10:30:00', 'Year-end campus favorites'),
(1, '2026-12-30', '2026-12-30 09:00:00', '2026-12-30 10:30:00', 'Khichuri & chingri balance'),
(1, '2026-12-31', '2026-12-31 09:00:00', '2026-12-31 10:30:00', 'New Year Eve special dawat'),
-- Dec 2026 Shobuj Bangla Bistro (Restaurant 2)
(2, '2026-12-10', '2026-12-10 08:30:00', '2026-12-10 10:00:00', 'Rainy-day khichuri & luchi'),
(2, '2026-12-18', '2026-12-18 08:30:00', '2026-12-18 10:00:00', 'Street-style chotpoti & bhuna day'),
(2, '2026-12-23', '2026-12-23 23:30:00', '2026-12-23 23:45:00', 'Fresh niramish bowls today'),
(2, '2026-12-26', '2026-12-26 09:00:00', '2026-12-26 10:30:00', 'Weekend green khichuri reset'),
(2, '2026-12-28', '2026-12-28 09:00:00', '2026-12-28 10:30:00', 'Chana masala & luchi Monday'),
-- Dec 2026 Dhakaiya Angar Grill (Restaurant 3)
(3, '2026-12-12', '2026-12-12 09:00:00', '2026-12-12 10:30:00', 'Weekend slow-cooked kala bhuna'),
(3, '2026-12-19', '2026-12-19 09:00:00', '2026-12-19 10:30:00', 'Charcoal chicken tikka night'),
(3, '2026-12-23', '2026-12-23 23:30:00', '2026-12-23 23:45:00', 'Evening Angar grill open'),
(3, '2026-12-27', '2026-12-27 09:00:00', '2026-12-27 10:30:00', 'Sunday kala bhuna platter'),
(3, '2026-12-30', '2026-12-30 09:00:00', '2026-12-30 10:30:00', 'Year-end BBQ & naan feast');

-- 14. Menu Entries (Weak Entity: restaurant_id + menu_date + entry_no)
INSERT INTO menu_entries (restaurant_id, menu_date, entry_no, item_id, meal_slot, available_qty, price_on_day) VALUES
-- Nov 2026
(1, '2026-11-24', 1, 1, 'Lunch', 25, 340.00),
(1, '2026-11-24', 2, 11, 'Dinner', 25, 250.00),
(1, '2026-11-26', 1, 3, 'Lunch', 20, 350.00),
(1, '2026-11-26', 2, 5, 'Dinner', 25, 180.00),
-- Dec 2026 Padma Catch Kitchen
(1, '2026-12-03', 1, 4, 'Breakfast', 20, 220.00),
(1, '2026-12-03', 2, 1, 'Lunch', 30, 340.00),
(1, '2026-12-03', 3, 5, 'Dinner', 25, 180.00),
(1, '2026-12-07', 1, 1, 'Lunch', 30, 340.00),
(1, '2026-12-07', 2, 11, 'Dinner', 28, 250.00),
(1, '2026-12-10', 1, 3, 'Lunch', 25, 350.00),
(1, '2026-12-10', 2, 12, 'Dinner', 28, 190.00),
(1, '2026-12-14', 1, 2, 'Lunch', 24, 320.00),
(1, '2026-12-14', 2, 1, 'Dinner', 26, 340.00),
(1, '2026-12-17', 1, 4, 'Breakfast', 18, 220.00),
(1, '2026-12-17', 2, 11, 'Lunch', 30, 250.00),
(1, '2026-12-17', 3, 5, 'Snacks', 20, 150.00),
(1, '2026-12-20', 1, 1, 'Lunch', 28, 340.00),
(1, '2026-12-20', 2, 3, 'Dinner', 22, 350.00),
(1, '2026-12-22', 1, 11, 'Lunch', 30, 250.00),
(1, '2026-12-22', 2, 2, 'Dinner', 20, 320.00),
(1, '2026-12-23', 1, 4, 'Breakfast', 20, 220.00),
(1, '2026-12-23', 2, 1, 'Lunch', 30, 340.00),
(1, '2026-12-23', 3, 2, 'Dinner', 25, 320.00),
(1, '2026-12-23', 4, 5, 'Snacks', 20, 150.00),
(1, '2026-12-24', 1, 1, 'Lunch', 28, 340.00),
(1, '2026-12-24', 2, 12, 'Dinner', 26, 190.00),
(1, '2026-12-25', 1, 11, 'Lunch', 30, 250.00),
(1, '2026-12-25', 2, 3, 'Dinner', 25, 350.00),
(1, '2026-12-26', 1, 4, 'Breakfast', 22, 220.00),
(1, '2026-12-26', 2, 5, 'Lunch', 26, 180.00),
(1, '2026-12-26', 3, 2, 'Dinner', 24, 320.00),
(1, '2026-12-27', 1, 3, 'Lunch', 28, 350.00),
(1, '2026-12-27', 2, 1, 'Dinner', 28, 340.00),
(1, '2026-12-28', 1, 1, 'Lunch', 30, 340.00),
(1, '2026-12-28', 2, 11, 'Dinner', 30, 250.00),
(1, '2026-12-29', 1, 12, 'Lunch', 25, 190.00),
(1, '2026-12-29', 2, 3, 'Dinner', 25, 350.00),
(1, '2026-12-30', 1, 5, 'Lunch', 28, 180.00),
(1, '2026-12-30', 2, 2, 'Dinner', 24, 320.00),
(1, '2026-12-31', 1, 1, 'Lunch', 30, 360.00),
(1, '2026-12-31', 2, 11, 'Dinner', 30, 270.00),
-- Shobuj Bangla Bistro (Restaurant 2)
(2, '2026-12-10', 1, 6, 'Lunch', 25, 165.00),
(2, '2026-12-10', 2, 7, 'Dinner', 25, 185.00),
(2, '2026-12-18', 1, 6, 'Lunch', 25, 165.00),
(2, '2026-12-18', 2, 8, 'Snacks', 20, 110.00),
(2, '2026-12-23', 1, 6, 'Lunch', 28, 165.00),
(2, '2026-12-23', 2, 7, 'Dinner', 24, 185.00),
(2, '2026-12-26', 1, 6, 'Lunch', 26, 165.00),
(2, '2026-12-28', 1, 7, 'Dinner', 28, 185.00),
-- Dhakaiya Angar Grill (Restaurant 3)
(3, '2026-12-12', 1, 9, 'Dinner', 22, 360.00),
(3, '2026-12-19', 1, 10, 'Dinner', 26, 275.00),
(3, '2026-12-23', 1, 9, 'Dinner', 24, 360.00),
(3, '2026-12-23', 2, 10, 'Lunch', 28, 275.00),
(3, '2026-12-27', 1, 9, 'Dinner', 25, 360.00),
(3, '2026-12-30', 1, 10, 'Dinner', 28, 275.00);

-- 15. Meal Bookings (Weak Entity: restaurant_id + menu_date + entry_no + booking_no)
INSERT INTO meal_bookings (
    restaurant_id, menu_date, entry_no, booking_no, subscription_id, meal_cost, status,
    booking_date, modification_time, quantity, portion_size, special_request, allergen_acknowledged
) VALUES
-- Amina Nov 2026 (sub 1: total delivered = 340 + 250 + 350 = ৳940)
(1, '2026-11-24', 1, 1, 1, 340.00, 'delivered', '2026-11-23 19:00:00', NULL, 1, 'regular', 'Extra mustard gravy', 0),
(1, '2026-11-24', 2, 1, 1, 250.00, 'delivered', '2026-11-23 19:05:00', NULL, 1, 'regular', NULL, 0),
(1, '2026-11-26', 1, 1, 1, 350.00, 'delivered', '2026-11-25 18:15:00', NULL, 1, 'regular', 'Extra lemon slice', 0),
-- Amina Dec 2026 (sub 2: budget ৳1,600 + ৳200 credit = ৳1,800; delivered = ৳1,620 -> 90.0% alert!)
(1, '2026-12-03', 2, 1, 2, 340.00, 'delivered', '2026-12-02 18:00:00', NULL, 1, 'regular', NULL, 0),
(1, '2026-12-07', 1, 1, 2, 340.00, 'delivered', '2026-12-06 19:10:00', NULL, 1, 'regular', 'Less oil', 0),
(1, '2026-12-07', 2, 1, 2, 250.00, 'delivered', '2026-12-06 19:12:00', NULL, 1, 'regular', NULL, 0),
(1, '2026-12-10', 1, 1, 2, 350.00, 'cancelled', '2026-12-09 16:00:00', '2026-12-09 20:00:00', 1, 'regular', NULL, 0),
(1, '2026-12-10', 2, 1, 2, 190.00, 'delivered', '2026-12-09 18:30:00', NULL, 1, 'regular', NULL, 0),
(1, '2026-12-17', 2, 1, 2, 250.00, 'delivered', '2026-12-16 17:45:00', NULL, 1, 'regular', 'Extra crispy onion', 0),
-- Upcoming bookings for Amina
(1, '2026-12-23', 2, 1, 2, 340.00, 'booked', '2026-12-22 20:00:00', NULL, 1, 'regular', 'Extra green chili', 0),
(1, '2026-12-24', 1, 1, 2, 340.00, 'booked', '2026-12-22 21:10:00', NULL, 1, 'regular', NULL, 0),
(1, '2026-12-27', 2, 1, 2, 340.00, 'booked', '2026-12-23 09:00:00', NULL, 1, 'large', 'Extra mustard paste', 0),
-- Rafiq Dec 2026 (sub 3, Shobuj Bangla Bistro)
(2, '2026-12-10', 1, 1, 3, 165.00, 'delivered', '2026-12-09 18:00:00', NULL, 1, 'large', 'No ghee (lactose-free)', 0),
(2, '2026-12-18', 1, 1, 3, 165.00, 'delivered', '2026-12-17 17:30:00', NULL, 1, 'regular', 'Achar on side', 0),
(2, '2026-12-23', 1, 1, 3, 165.00, 'booked', '2026-12-22 19:20:00', NULL, 1, 'large', 'Extra begun bhaja', 0),
-- Nadia Dec 2026 (sub 4, Dhakaiya Angar Grill)
(3, '2026-12-12', 1, 1, 4, 360.00, 'delivered', '2026-12-11 19:00:00', NULL, 1, 'large', 'Extra kala bhuna gravy', 0),
(3, '2026-12-19', 1, 1, 4, 275.00, 'delivered', '2026-12-18 18:45:00', NULL, 1, 'regular', NULL, 0),
(3, '2026-12-23', 1, 1, 4, 360.00, 'booked', '2026-12-22 20:30:00', NULL, 1, 'large', NULL, 0),
-- Missed & delivered examples
(1, '2026-12-20', 1, 1, 2, 340.00, 'missed', '2026-12-19 20:00:00', NULL, 1, 'regular', NULL, 0),
(1, '2026-12-22', 1, 1, 2, 250.00, 'delivered', '2026-12-21 18:00:00', NULL, 1, 'regular', NULL, 0);

-- 16. Delivery Records (only delivered/collected/partial charged)
INSERT INTO delivery_records (
    record_id, restaurant_id, menu_date, entry_no, booking_no,
    delivered_date, actual_cost, confirmation_status, qty_received, substitution_applied, notes, confirmed_by_user_id
) VALUES
(1, 1, '2026-11-24', 1, 1, '2026-11-24 12:35:00', 340.00, 'delivered', 1, NULL, 'Handed at Rokeya Hall gate', 5),
(2, 1, '2026-11-24', 2, 1, '2026-11-24 19:15:00', 250.00, 'collected', 1, NULL, 'Collected at counter', 5),
(3, 1, '2026-11-26', 1, 1, '2026-11-26 12:40:00', 350.00, 'delivered', 1, NULL, 'On time', 5),
(4, 1, '2026-12-03', 2, 1, '2026-12-03 12:30:00', 340.00, 'delivered', 1, NULL, 'Delivered warm', 5),
(5, 1, '2026-12-07', 1, 1, '2026-12-07 12:50:00', 340.00, 'delivered', 1, NULL, 'Prepared with less oil', 5),
(6, 1, '2026-12-07', 2, 1, '2026-12-07 19:20:00', 250.00, 'collected', 1, NULL, 'Collected by resident', 5),
(7, 1, '2026-12-10', 2, 1, '2026-12-10 19:10:00', 190.00, 'delivered', 1, NULL, 'Extra crispy paratha', 5),
(8, 1, '2026-12-17', 2, 1, '2026-12-17 12:45:00', 250.00, 'delivered', 1, NULL, 'Delivered hot', 5),
(9, 1, '2026-12-20', 1, 1, '2026-12-20 13:30:00', 0.00, 'missed', 0, NULL, 'Customer away during delivery window', 5),
(10, 1, '2026-12-22', 1, 1, '2026-12-22 12:35:00', 250.00, 'delivered', 1, NULL, 'Confirmed by staff', 5),
(11, 2, '2026-12-10', 1, 1, '2026-12-10 12:40:00', 165.00, 'delivered', 1, 'Mustard oil instead of ghee', 'Lactose-free request followed', 6),
(12, 2, '2026-12-18', 1, 1, '2026-12-18 12:35:00', 165.00, 'collected', 1, NULL, 'Collected at counter', 6),
(13, 3, '2026-12-12', 1, 1, '2026-12-12 19:25:00', 360.00, 'delivered', 1, NULL, 'Delivered piping hot', 7),
(14, 3, '2026-12-19', 1, 1, '2026-12-19 19:15:00', 275.00, 'delivered', 1, NULL, 'Delivered on schedule', 7);

-- 17. Meal Preparations (wasted_qty is DERIVED = prepared_qty - actual_qty)
INSERT INTO meal_preparations (
    restaurant_id, item_id, prep_date, meal_slot, prep_mode,
    forecast_qty, prepared_qty, served_qty, actual_qty, leftover_qty, prep_status, notes
) VALUES
(1, 1, '2026-12-22', 'Lunch', 'batch', 24, 25, 22, 22, 3, 'completed', 'Slight over-prep due to rain'),
(1, 11, '2026-12-22', 'Lunch', 'batch', 28, 28, 27, 27, 1, 'completed', 'Most popular student box'),
(1, 4, '2026-12-23', 'Breakfast', 'hybrid', 14, 15, 12, 12, 3, 'completed', 'Morning service complete'),
(1, 1, '2026-12-23', 'Lunch', 'batch', 26, 26, 18, 18, 8, 'ready', 'Active lunch window'),
(1, 2, '2026-12-23', 'Dinner', 'batch', 20, 18, 0, 0, 0, 'in_progress', 'Simmering coconut malai gravy'),
(1, 5, '2026-12-23', 'Snacks', 'cook_to_order', 12, 10, 0, 0, 0, 'pending', 'Prepping begun bhaja & khichuri'),
(2, 6, '2026-12-23', 'Lunch', 'batch', 22, 22, 15, 15, 7, 'ready', 'Fresh niramish batch'),
(3, 9, '2026-12-23', 'Dinner', 'batch', 20, 20, 0, 0, 0, 'in_progress', 'Slow cooking kala bhuna since 2 PM');

-- 18. Invoices (one per subscription per billing month)
INSERT INTO invoices (invoice_id, subscription_id, billing_month, issued_date, due_date, status, notes) VALUES
(1, 1, '2026-11', '2026-11-30', '2026-12-05', 'paid', 'November 2026 monthly statement'),
(2, 2, '2026-12', '2026-12-22', '2026-12-31', 'partial', 'December 2026 running statement'),
(3, 3, '2026-12', '2026-12-22', '2026-12-31', 'unpaid', 'December 2026 vegetarian plan statement'),
(4, 4, '2026-12', '2026-12-22', '2026-12-31', 'unpaid', 'December 2026 Angar grill statement');

-- 19. Booking Adjustments
INSERT INTO booking_adjustments (
    adjustment_id, subscription_id, restaurant_id, menu_date, entry_no, booking_no,
    billing_month, adjustment_type, amount, reason, created_by_user_id
) VALUES
(1, 2, 1, '2026-12-10', 2, 1, '2026-12', 'discount', -120.00, 'Gold member loyalty credit adjustment', 4),
(2, 1, NULL, NULL, NULL, NULL, '2026-11', 'discount', -90.00, 'Welcome membership perk', 4);

-- 20. Payments (BDT / ৳)
INSERT INTO payments (payment_id, invoice_id, amount, payment_date, payment_method, transaction_ref, receipt_no, notes) VALUES
(1, 1, 850.00, '2026-12-02 14:22:00', 'mobile_banking', 'TXN-NOV-884102', 'RCPT-2026-1101', 'Full settlement for November via bKash'),
(2, 2, 700.00, '2026-12-15 10:15:00', 'mobile_banking', 'TXN-DEC-912304', 'RCPT-2026-1201', 'Partial mid-month payment');

-- 21. Customer Feedback (only for delivered meals, max 1 per delivery_record)
INSERT INTO feedback (
    feedback_id, record_id, customer_id, rating, taste_rating, freshness_rating, portion_rating,
    complaint_type, comment, restaurant_response, responded_at, created_at
) VALUES
(1, 1, 1, 5, 5, 5, 5, 'none', 'The bhapa ilish was rich, fragrant with shorshe, and arrived piping hot!', 'Thank you Amina! Glad you loved the fresh Chandpur ilish.', '2026-11-24 16:00:00', '2026-11-24 14:10:00'),
(2, 4, 1, 5, 5, 5, 4, 'none', 'Consistent homestyle taste and super fresh chinigura rice.', 'We appreciate your steady feedback!', '2026-12-03 18:00:00', '2026-12-03 15:00:00'),
(3, 5, 1, 3, 4, 4, 2, 'insufficient_portion', 'Gravy was lovely, though the rice portion felt smaller than usual.', NULL, NULL, '2026-12-07 14:20:00'),
(4, 11, 2, 5, 5, 5, 5, 'none', 'Appreciate remembering no ghee! The mustard oil khichuri tasted just like home.', 'Happy to customize for you Rafiq!', '2026-12-10 17:30:00', '2026-12-10 14:00:00'),
(5, 13, 3, 5, 5, 4, 5, 'none', 'Tender smoky beef kala bhuna with authentic spices.', NULL, NULL, '2026-12-12 21:00:00');

-- 22. Meal Issues
INSERT INTO meal_issues (
    issue_id, restaurant_id, menu_date, entry_no, booking_no, reported_by_user_id,
    issue_type, description, resolution_status, resolution_note
) VALUES
(1, 1, '2026-12-07', 1, 1, 5, 'portion_issue', 'Customer noted smaller chinigura rice scoop during peak lunch rush.', 'investigating', 'Rechecking standard portion ladle at plating station.'),
(2, 1, '2026-12-20', 1, 1, 5, 'late_delivery', 'Resident stepped out before arrival; meal marked missed and not charged.', 'resolved', 'Confirmed ৳0 charge on statement.');

-- 23. Notifications
INSERT INTO notifications (notification_id, customer_id, user_id, category, title, message, is_read) VALUES
(1, 1, 1, 'budget', 'Approaching Monthly Budget', 'You have used 90.0% of your ৳1,800 December meal budget (৳1,620 spent, ৳180 remaining).', 0),
(2, 1, 1, 'menu_change', 'Menu Update: Dec 24 Winter Eve', 'Padma Catch Kitchen updated the Dec 24 menu with Bhapa Ilish Platter and Paneer Masala & Paratha.', 0),
(3, 1, 1, 'payment', 'Payment Reminder', 'Your December invoice (#2) has an outstanding balance of ৳600 due on Dec 31, 2026.', 0),
(4, 2, 2, 'allergen', 'Allergen Reminder', 'Chana Masala & Luchi may contain Tree Nuts. Alternatives are available on your calendar.', 0),
(5, 3, 3, 'booking', 'Upcoming Dinner Confirmed', 'Beef Kala Bhuna Box is booked for tonight (Dec 23) from Dhakaiya Angar Grill.', 1);

-- =============================================================================
-- MealLink Sample Seed Data (December 2026 & November 2026 history)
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
(1, 'Shellfish', 'Prawns, crab, lobster — high anaphylaxis risk'),
(2, 'Fish', 'Finfish such as salmon, tuna, cod'),
(3, 'Gluten', 'Wheat, pasta, bread, soy sauce'),
(4, 'Dairy', 'Milk, butter, cream, cheese, yogurt'),
(5, 'Tree Nuts', 'Pine nuts, almonds, cashews'),
(6, 'Soy', 'Soy sauce, tofu, edamame'),
(7, 'Sesame', 'Sesame oil, seeds, tahini');

-- 3. Lookup: Ingredients
INSERT INTO ingredients (ingredient_id, name, unit) VALUES
(1, 'Salmon Fillet', 'g'),
(2, 'King Prawns', 'g'),
(3, 'Ahi Tuna', 'g'),
(4, 'Jasmine Rice', 'g'),
(5, 'Brown Rice', 'g'),
(6, 'Coconut Milk', 'ml'),
(7, 'Asparagus', 'g'),
(8, 'Avocado', 'g'),
(9, 'Sweet Potato', 'g'),
(10, 'Chickpeas', 'g'),
(11, 'Baby Kale', 'g'),
(12, 'Penne Pasta', 'g'),
(13, 'Fresh Basil Pesto', 'g'),
(14, 'Cherry Tomatoes', 'g'),
(15, 'Beef Short Ribs', 'g'),
(16, 'Chicken Breast', 'g'),
(17, 'Feta Cheese', 'g'),
(18, 'Baby Carrots', 'g');

-- 4. Restaurants
INSERT INTO restaurants (restaurant_id, restaurant_name, location, contact, description, specialty_category) VALUES
(1, 'Coral Harbor Kitchen', 'North Dorm Promenade, Block A', '+880 1711-204010', 'Fresh coastal seafood, balanced grain bowls, and chef-crafted hostel meal plans.', 'Seafood'),
(2, 'Sage & Stem Bistro', 'University Garden Lane, Hall 3', '+880 1711-204020', 'Vibrant farm-to-tray vegetarian comfort dishes, hearty salads, and herb-forward pastas.', 'Vegetarian'),
(3, 'Ember Oak Smokehouse', 'South Residence Arcade, Wing C', '+880 1711-204030', 'Slow-roasted BBQ cuts, chargrilled protein bowls, and wholesome high-energy dinners.', 'BBQ / Meat');

-- 5. Customers (Disjoint specialization)
INSERT INTO customers (customer_id, name, address, phone, email, calorie_limit, customer_type) VALUES
(1, 'Amina Rahman', 'Maple Dormitory, Room 304', '+880 1812-334455', 'amina@meallink.edu', 2100, 'membership_holder'),
(2, 'Rafiqul Islam', 'Cedar Hostel, Room 118', '+880 1812-556677', 'rafiq@meallink.edu', 1950, 'membership_holder'),
(3, 'Nadia Chowdhury', 'Oak Residence, Room 412', '+880 1812-778899', 'nadia@meallink.edu', 2200, 'regular');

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
(1, 1, 'severe'),   -- Amina allergic to Shellfish (triggers warning on Coconut Prawn Curry!)
(2, 5, 'moderate'), -- Rafiq allergic to Tree Nuts (triggers warning on Basil Pesto Pasta!)
(3, 7, 'mild');     -- Nadia allergic to Sesame

-- 6. Users (Role-based authentication)
-- Passwords hashed with PBKDF2-SHA256
INSERT INTO users (user_id, email, password_hash, full_name, role, customer_id, restaurant_id, is_active) VALUES
(1, 'amina@meallink.edu', 'pbkdf2_sha256$120000$meallinkcustsalt$5f8111eaaf1abf3f3e631f0184e445472329026739ef4e214556d260975ed1de', 'Amina Rahman', 'customer', 1, NULL, 1),
(2, 'rafiq@meallink.edu', 'pbkdf2_sha256$120000$meallinkcustsalt$5f8111eaaf1abf3f3e631f0184e445472329026739ef4e214556d260975ed1de', 'Rafiqul Islam', 'customer', 2, NULL, 1),
(3, 'nadia@meallink.edu', 'pbkdf2_sha256$120000$meallinkcustsalt$5f8111eaaf1abf3f3e631f0184e445472329026739ef4e214556d260975ed1de', 'Nadia Chowdhury', 'customer', 3, NULL, 1),
(4, 'manager@meallink.edu', 'pbkdf2_sha256$120000$meallinkmgrsalt1$c30773c6e87e5ab0191786771f3d6d8e84d5633b9b027bed7186d89373226c59', 'Tariq Hossain', 'manager', NULL, 1, 1),
(5, 'staff@meallink.edu', 'pbkdf2_sha256$120000$meallinkstfsalt1$e85781cc48cb5a8fc86ddb5c077f3e72f2cd295bbe8ea7dadac3b16a16eca11a', 'Sadia Karin', 'staff', NULL, 1, 1),
(6, 'sage.manager@meallink.edu', 'pbkdf2_sha256$120000$meallinkmgrsalt1$c30773c6e87e5ab0191786771f3d6d8e84d5633b9b027bed7186d89373226c59', 'Farhana Akter', 'manager', NULL, 2, 1),
(7, 'ember.manager@meallink.edu', 'pbkdf2_sha256$120000$meallinkmgrsalt1$c30773c6e87e5ab0191786771f3d6d8e84d5633b9b027bed7186d89373226c59', 'Kamrul Hasan', 'manager', NULL, 3, 1);

-- 7. Meal Plans
INSERT INTO meal_plans (plan_id, restaurant_id, plan_name, meals_per_month, monthly_price, meal_slots, description, is_active) VALUES
(1, 1, 'Coastal Classic 30', 30, 185.00, 'Breakfast, Lunch, Dinner', 'One chef-prepared seafood or balanced bowl daily for a full month.', 1),
(2, 1, 'Harbor Flex 20', 20, 128.00, 'Lunch, Dinner, Snacks', 'Flexible weekday plan with high-protein coastal bowls and light snacks.', 1),
(3, 2, 'Green Wellness 30', 30, 145.00, 'Breakfast, Lunch, Dinner', 'Plant-forward seasonal dishes curated for wholesome hostel living.', 1),
(4, 2, 'Plant Starter 15', 15, 78.00, 'Lunch, Dinner', 'Great starter schedule for vegetarian lunches and comforting pastas.', 1),
(5, 3, 'Smokehouse Feast 30', 30, 198.00, 'Lunch, Dinner, Snacks', 'Slow-roasted BBQ and chargrilled proteins built for active appetites.', 1),
(6, 3, 'Grill Weekday 20', 20, 136.00, 'Lunch, Dinner', 'Hearty weekday dinners and smoky protein lunches without weekend commitment.', 1);

-- 8. Meal Items (Overlapping dietary specialization flags)
INSERT INTO meal_items (
    item_id, restaurant_id, item_name, category, description, availability_status, calories, price,
    image_url, highlight_1, highlight_2, highlight_3,
    is_vegetarian, is_non_veg, is_gluten_free, is_keto, is_lactose_free, protein_g, carbs_g
) VALUES
-- Coral Harbor Kitchen (Seafood - #E9824B)
(1, 1, 'Honey Garlic Salmon', 'Seafood', 'Flame-kissed salmon fillet glazed in warm honey garlic with charred asparagus and herb rice.', 'available', 540, 8.90,
 '/assets/images/honey-garlic-salmon.jpg', '540 kcal', 'High Protein', 'Gluten-Free',
 0, 1, 1, 0, 1, 42, 34),

(2, 1, 'Coconut Prawn Curry', 'Seafood', 'Tender coastal prawns simmered in silky coral coconut curry with lime and steamed jasmine rice.', 'available', 495, 8.50,
 '/assets/images/coconut-prawn-curry.jpg', '495 kcal', 'Dairy-Free', 'Chef Special',
 0, 1, 1, 0, 1, 34, 38),

(3, 1, 'Seared Tuna Bowl', 'Seafood', 'Sesame-crusted ahi tuna over warm brown rice with creamy avocado, edamame, and crisp radish.', 'available', 510, 9.20,
 '/assets/images/seared-tuna-bowl.jpg', '510 kcal', 'Omega-3 Rich', 'Balanced',
 0, 1, 0, 0, 1, 40, 42),

(4, 1, 'Morning Herb Salmon Plate', 'Seafood', 'Light breakfast portion of flaked salmon, asparagus spears, and lemon rice pilaf.', 'available', 380, 6.40,
 '/assets/images/honey-garlic-salmon.jpg', '380 kcal', 'Light Start', 'Keto-Friendly',
 0, 1, 1, 1, 1, 29, 14),

(5, 1, 'Garden Harvest Bowl', 'Vegetarian', 'Roasted sweet potato, crispy chickpeas, baby kale, avocado, feta, and green herb tahini.', 'available', 440, 6.80,
 '/assets/images/garden-harvest-bowl.jpg', '440 kcal', 'Fiber Rich', 'Vegetarian',
 1, 0, 1, 0, 0, 18, 46),

-- Sage & Stem Bistro (Vegetarian - #527C43)
(6, 2, 'Garden Harvest Bowl', 'Vegetarian', 'Golden roasted sweet potato, spiced chickpeas, avocado, and kale drizzled with herb tahini.', 'available', 450, 6.20,
 '/assets/images/garden-harvest-bowl.jpg', '450 kcal', 'Plant-Powered', 'Gluten-Free',
 1, 0, 1, 0, 0, 19, 48),

(7, 2, 'Basil Pesto Pasta', 'Vegetarian', 'Al dente artisan penne folded in bright garden basil pesto with blistered tomatoes and pine nuts.', 'available', 520, 6.80,
 '/assets/images/basil-pesto-pasta.jpg', '520 kcal', 'Fresh Basil', 'Comfort Classic',
 1, 0, 0, 0, 0, 17, 64),

(8, 2, 'Morning Greens Snack Cup', 'Vegetarian', 'Warm chickpea & roasted sweet potato snack bowl with toasted herbs and citrus olive oil.', 'available', 290, 4.10,
 '/assets/images/garden-harvest-bowl.jpg', '290 kcal', 'Light Bite', 'Lactose-Free',
 1, 0, 1, 0, 1, 11, 32),

-- Ember Oak Smokehouse (BBQ / Meat - #925344)
(9, 3, 'Smoky BBQ Short Ribs', 'BBQ / Meat', 'Slow-roasted terracotta-glazed beef short ribs paired with charred sweet corn and crisp slaw.', 'available', 680, 9.80,
 '/assets/images/smoky-bbq-ribs.jpg', '680 kcal', 'Slow-Smoked', 'High Protein',
 0, 1, 1, 0, 1, 48, 28),

(10, 3, 'Chargrilled Herb Chicken', 'BBQ / Meat', 'Juicy harissa-herb chicken breast sliced over garlic mash with honey-glazed baby carrots.', 'available', 530, 8.20,
 '/assets/images/grilled-herb-chicken.jpg', '530 kcal', 'Lean Protein', 'Gluten-Free',
 0, 1, 1, 0, 0, 46, 30),

(11, 1, 'Chargrilled Herb Chicken', 'BBQ / Meat', 'House-marinated herb chicken breast served warm with roasted baby carrots and savory pan jus.', 'available', 515, 7.90,
 '/assets/images/grilled-herb-chicken.jpg', '515 kcal', '45g Protein', 'Student Fav',
 0, 1, 1, 0, 0, 45, 28),

(12, 1, 'Basil Pesto Penne', 'Vegetarian', 'Signature vegetarian comfort pasta tossed in fresh basil pesto, cherry tomatoes, and shaved cheese.', 'available', 510, 6.50,
 '/assets/images/basil-pesto-pasta.jpg', '510 kcal', 'Meat-Free', 'Fresh Daily',
 1, 0, 0, 0, 0, 16, 62);

-- 9. Recipes (Meal Item -> Raw Ingredients for preparation forecasting)
INSERT INTO meal_item_ingredients (item_id, ingredient_id, qty_per_portion) VALUES
(1, 1, 180.00), (1, 7, 90.00), (1, 4, 120.00),
(2, 2, 160.00), (2, 6, 120.00), (2, 4, 130.00),
(3, 3, 150.00), (3, 5, 130.00), (3, 8, 60.00),
(4, 1, 110.00), (4, 7, 70.00), (4, 4, 80.00),
(5, 9, 120.00), (5, 10, 80.00), (5, 11, 60.00), (5, 8, 50.00), (5, 17, 30.00),
(6, 9, 130.00), (6, 10, 85.00), (6, 11, 65.00), (6, 8, 55.00), (6, 17, 30.00),
(7, 12, 140.00), (7, 13, 45.00), (7, 14, 70.00),
(8, 9, 80.00), (8, 10, 75.00),
(9, 15, 220.00), (9, 18, 80.00),
(10, 16, 190.00), (10, 18, 90.00),
(11, 16, 180.00), (11, 18, 85.00),
(12, 12, 140.00), (12, 13, 45.00), (12, 14, 70.00);

-- 10. Meal Item Allergens (M:N)
INSERT INTO meal_item_allergens (item_id, allergen_id) VALUES
(1, 2), -- Honey Garlic Salmon: Fish
(2, 1), -- Coconut Prawn Curry: Shellfish
(3, 2), (3, 6), (3, 7), -- Seared Tuna Bowl: Fish, Soy, Sesame
(4, 2), -- Morning Herb Salmon: Fish
(5, 4), (5, 7), -- Garden Harvest Bowl: Dairy (feta), Sesame (tahini)
(6, 4), (6, 7), -- Garden Harvest Bowl (Sage): Dairy, Sesame
(7, 3), (7, 4), (7, 5), -- Basil Pesto Pasta: Gluten, Dairy, Tree Nuts
(9, 6), -- Smoky BBQ Short Ribs: Soy (glaze)
(10, 4), -- Chargrilled Herb Chicken: Dairy (garlic mash)
(11, 4), -- Chargrilled Herb Chicken (Coral): Dairy
(12, 3), (12, 4), (12, 5); -- Basil Pesto Penne (Coral): Gluten, Dairy, Tree Nuts

-- 11. Customer Meal Preferences (M:N)
INSERT INTO customer_meal_preferences (customer_id, item_id, preference_type, portion_preference, notes) VALUES
(1, 1, 'favorite', 'regular', 'Extra lemon slice on the side'),
(1, 11, 'preferred', 'regular', 'Light gravy please'),
(1, 2, 'avoid', 'small', 'Shellfish allergy'),
(2, 6, 'favorite', 'large', 'Extra crispy chickpeas, no feta'),
(2, 5, 'preferred', 'regular', 'Tahini on the side'),
(3, 9, 'favorite', 'large', 'Smoky glaze on ribs'),
(3, 10, 'preferred', 'regular', 'Well-seasoned carrots');

-- 12. Subscriptions
INSERT INTO subscriptions (subscription_id, customer_id, plan_id, status, month_year, monthly_budget, carried_fwd_credit, preferred_schedule) VALUES
(1, 1, 1, 'expired', '2026-11', 90.00, 0.00, 'Mon-Fri • Lunch & Dinner'),
(2, 1, 1, 'active', '2026-12', 45.00, 5.00, 'Mon-Sun • Lunch & Dinner'),
(3, 2, 3, 'active', '2026-12', 110.00, 0.00, 'Mon-Sat • Lunch'),
(4, 3, 5, 'active', '2026-12', 140.00, 0.00, 'Mon-Sun • Dinner');

-- 13. Daily Menus (Weak Entity: restaurant_id + menu_date)
-- Includes November history + full December 2026 calendar across Restaurant 1 (Coral Harbor) + key dates for 2 & 3
INSERT INTO daily_menus (restaurant_id, menu_date, modify_cutoff_time, booking_cutoff_time, notes) VALUES
-- Nov 2026 history
(1, '2026-11-24', '2026-11-24 09:00:00', '2026-11-24 10:00:00', 'Late autumn seafood menu'),
(1, '2026-11-26', '2026-11-26 09:00:00', '2026-11-26 10:00:00', 'Harvest coastal specials'),
-- Dec 2026 Coral Harbor Kitchen (Restaurant 1)
(1, '2026-12-03', '2026-12-03 08:30:00', '2026-12-03 10:00:00', 'Winter kickoff coastal tray'),
(1, '2026-12-07', '2026-12-07 08:30:00', '2026-12-07 10:00:00', 'Fresh Atlantic salmon delivery'),
(1, '2026-12-10', '2026-12-10 08:30:00', '2026-12-10 10:00:00', 'Balanced bowls & pesto special'),
(1, '2026-12-14', '2026-12-14 08:30:00', '2026-12-14 10:00:00', 'Chef special coconut prawn curry'),
(1, '2026-12-17', '2026-12-17 08:30:00', '2026-12-17 10:00:00', 'High-protein finals week menu'),
(1, '2026-12-20', '2026-12-20 08:30:00', '2026-12-20 10:00:00', 'Sunday comfort selection'),
(1, '2026-12-22', '2026-12-22 08:30:00', '2026-12-22 10:00:00', 'Herb chicken & salmon favorites'),
(1, '2026-12-23', '2026-12-23 23:30:00', '2026-12-23 23:45:00', 'Today — evening orders open until 11:45 PM'),
(1, '2026-12-24', '2026-12-24 09:00:00', '2026-12-24 10:30:00', 'Festive Eve coastal bowls'),
(1, '2026-12-25', '2026-12-25 09:00:00', '2026-12-25 10:30:00', 'Holiday roast & salmon specials'),
(1, '2026-12-26', '2026-12-26 09:00:00', '2026-12-26 10:30:00', 'Weekend wellness menu'),
(1, '2026-12-27', '2026-12-27 09:00:00', '2026-12-27 10:30:00', 'Sunday harvest & tuna poke'),
(1, '2026-12-28', '2026-12-28 09:00:00', '2026-12-28 10:30:00', 'Fresh catch Monday'),
(1, '2026-12-29', '2026-12-29 09:00:00', '2026-12-29 10:30:00', 'Year-end favorites'),
(1, '2026-12-30', '2026-12-30 09:00:00', '2026-12-30 10:30:00', 'Coastal & vegetarian balance'),
(1, '2026-12-31', '2026-12-31 09:00:00', '2026-12-31 10:30:00', 'New Year Eve special dinner'),
-- Dec 2026 Sage & Stem Bistro (Restaurant 2)
(2, '2026-12-10', '2026-12-10 08:30:00', '2026-12-10 10:00:00', 'Organic greens & pesto day'),
(2, '2026-12-18', '2026-12-18 08:30:00', '2026-12-18 10:00:00', 'Roasted root harvest tray'),
(2, '2026-12-23', '2026-12-23 23:30:00', '2026-12-23 23:45:00', 'Fresh garden bowls today'),
(2, '2026-12-26', '2026-12-26 09:00:00', '2026-12-26 10:30:00', 'Weekend green reset'),
(2, '2026-12-28', '2026-12-28 09:00:00', '2026-12-28 10:30:00', 'Basil pesto Monday'),
-- Dec 2026 Ember Oak Smokehouse (Restaurant 3)
(3, '2026-12-12', '2026-12-12 09:00:00', '2026-12-12 10:30:00', 'Weekend slow-smoke ribs'),
(3, '2026-12-19', '2026-12-19 09:00:00', '2026-12-19 10:30:00', 'Chargrilled herb chicken night'),
(3, '2026-12-23', '2026-12-23 23:30:00', '2026-12-23 23:45:00', 'Evening smokehouse open'),
(3, '2026-12-27', '2026-12-27 09:00:00', '2026-12-27 10:30:00', 'Sunday BBQ platter'),
(3, '2026-12-30', '2026-12-30 09:00:00', '2026-12-30 10:30:00', 'Year-end grill feast');

-- 14. Menu Entries (Weak Entity: restaurant_id + menu_date + entry_no)
INSERT INTO menu_entries (restaurant_id, menu_date, entry_no, item_id, meal_slot, available_qty, price_on_day) VALUES
-- Nov 2026
(1, '2026-11-24', 1, 1, 'Lunch', 25, 8.90),
(1, '2026-11-24', 2, 11, 'Dinner', 25, 7.90),
(1, '2026-11-26', 1, 3, 'Lunch', 20, 9.20),
(1, '2026-11-26', 2, 5, 'Dinner', 25, 6.80),
-- Dec 2026 Coral Harbor Kitchen
(1, '2026-12-03', 1, 4, 'Breakfast', 20, 6.40),
(1, '2026-12-03', 2, 1, 'Lunch', 30, 8.90),
(1, '2026-12-03', 3, 5, 'Dinner', 25, 6.80),
(1, '2026-12-07', 1, 1, 'Lunch', 30, 8.90),
(1, '2026-12-07', 2, 11, 'Dinner', 28, 7.90),
(1, '2026-12-10', 1, 3, 'Lunch', 25, 9.20),
(1, '2026-12-10', 2, 12, 'Dinner', 28, 6.50),
(1, '2026-12-14', 1, 2, 'Lunch', 24, 8.50),
(1, '2026-12-14', 2, 1, 'Dinner', 26, 8.90),
(1, '2026-12-17', 1, 4, 'Breakfast', 18, 6.40),
(1, '2026-12-17', 2, 11, 'Lunch', 30, 7.90),
(1, '2026-12-17', 3, 5, 'Snacks', 20, 5.20),
(1, '2026-12-20', 1, 1, 'Lunch', 28, 8.90),
(1, '2026-12-20', 2, 3, 'Dinner', 22, 9.20),
(1, '2026-12-22', 1, 11, 'Lunch', 30, 7.90),
(1, '2026-12-22', 2, 2, 'Dinner', 20, 8.50),
(1, '2026-12-23', 1, 4, 'Breakfast', 20, 6.40),
(1, '2026-12-23', 2, 1, 'Lunch', 30, 8.90),
(1, '2026-12-23', 3, 2, 'Dinner', 25, 8.50),
(1, '2026-12-23', 4, 5, 'Snacks', 20, 5.50),
(1, '2026-12-24', 1, 1, 'Lunch', 28, 8.90),
(1, '2026-12-24', 2, 12, 'Dinner', 26, 6.50),
(1, '2026-12-25', 1, 11, 'Lunch', 30, 7.90),
(1, '2026-12-25', 2, 3, 'Dinner', 25, 9.20),
(1, '2026-12-26', 1, 4, 'Breakfast', 22, 6.40),
(1, '2026-12-26', 2, 5, 'Lunch', 26, 6.80),
(1, '2026-12-26', 3, 2, 'Dinner', 24, 8.50),
(1, '2026-12-27', 1, 3, 'Lunch', 28, 9.20),
(1, '2026-12-27', 2, 1, 'Dinner', 28, 8.90),
(1, '2026-12-28', 1, 1, 'Lunch', 30, 8.90),
(1, '2026-12-28', 2, 11, 'Dinner', 30, 7.90),
(1, '2026-12-29', 1, 12, 'Lunch', 25, 6.50),
(1, '2026-12-29', 2, 3, 'Dinner', 25, 9.20),
(1, '2026-12-30', 1, 5, 'Lunch', 28, 6.80),
(1, '2026-12-30', 2, 2, 'Dinner', 24, 8.50),
(1, '2026-12-31', 1, 1, 'Lunch', 30, 9.40),
(1, '2026-12-31', 2, 11, 'Dinner', 30, 8.40),
-- Sage & Stem Bistro (Restaurant 2)
(2, '2026-12-10', 1, 6, 'Lunch', 25, 6.20),
(2, '2026-12-10', 2, 7, 'Dinner', 25, 6.80),
(2, '2026-12-18', 1, 6, 'Lunch', 25, 6.20),
(2, '2026-12-18', 2, 8, 'Snacks', 20, 4.10),
(2, '2026-12-23', 1, 6, 'Lunch', 28, 6.20),
(2, '2026-12-23', 2, 7, 'Dinner', 24, 6.80),
(2, '2026-12-26', 1, 6, 'Lunch', 26, 6.20),
(2, '2026-12-28', 1, 7, 'Dinner', 28, 6.80),
-- Ember Oak Smokehouse (Restaurant 3)
(3, '2026-12-12', 1, 9, 'Dinner', 22, 9.80),
(3, '2026-12-19', 1, 10, 'Dinner', 26, 8.20),
(3, '2026-12-23', 1, 9, 'Dinner', 24, 9.80),
(3, '2026-12-23', 2, 10, 'Lunch', 28, 8.20),
(3, '2026-12-27', 1, 9, 'Dinner', 25, 9.80),
(3, '2026-12-30', 1, 10, 'Dinner', 28, 8.20);

-- 15. Meal Bookings (Weak Entity: restaurant_id + menu_date + entry_no + booking_no)
INSERT INTO meal_bookings (
    restaurant_id, menu_date, entry_no, booking_no, subscription_id, meal_cost, status,
    booking_date, modification_time, quantity, portion_size, special_request, allergen_acknowledged
) VALUES
-- Amina Nov 2026 (sub 1)
(1, '2026-11-24', 1, 1, 1, 8.90, 'delivered', '2026-11-23 19:00:00', NULL, 1, 'regular', 'Extra lemon', 0),
(1, '2026-11-24', 2, 1, 1, 7.90, 'delivered', '2026-11-23 19:05:00', NULL, 1, 'regular', NULL, 0),
(1, '2026-11-26', 1, 1, 1, 9.20, 'delivered', '2026-11-25 18:15:00', NULL, 1, 'regular', 'Soy sauce on side', 0),
-- Amina Dec 2026 (sub 2, budget $45 + $5 credit = $50; delivered = $40.70 -> 81.4% triggers alert!)
(1, '2026-12-03', 2, 1, 2, 8.90, 'delivered', '2026-12-02 18:00:00', NULL, 1, 'regular', NULL, 0),
(1, '2026-12-07', 1, 1, 2, 8.90, 'delivered', '2026-12-06 19:10:00', NULL, 1, 'regular', 'No butter', 0),
(1, '2026-12-07', 2, 1, 2, 7.90, 'delivered', '2026-12-06 19:12:00', NULL, 1, 'regular', NULL, 0),
(1, '2026-12-10', 1, 1, 2, 9.20, 'cancelled', '2026-12-09 16:00:00', '2026-12-09 20:00:00', 1, 'regular', NULL, 0),
(1, '2026-12-10', 2, 1, 2, 6.50, 'delivered', '2026-12-09 18:30:00', NULL, 1, 'regular', NULL, 0),
(1, '2026-12-17', 2, 1, 2, 7.90, 'delivered', '2026-12-16 17:45:00', NULL, 1, 'regular', 'Warm herb carrots', 0),
-- Upcoming bookings for Amina (can be viewed / confirmed by staff / modified before cutoff)
(1, '2026-12-23', 2, 1, 2, 8.90, 'booked', '2026-12-22 20:00:00', NULL, 1, 'regular', 'Extra lemon wedge', 0),
(1, '2026-12-24', 1, 1, 2, 8.90, 'booked', '2026-12-22 21:10:00', NULL, 1, 'regular', NULL, 0),
(1, '2026-12-27', 2, 1, 2, 8.90, 'booked', '2026-12-23 09:00:00', NULL, 1, 'large', 'Extra asparagus', 0),
-- Rafiq Dec 2026 (sub 3, Sage & Stem)
(2, '2026-12-10', 1, 1, 3, 6.20, 'delivered', '2026-12-09 18:00:00', NULL, 1, 'large', 'No feta (lactose-free)', 0),
(2, '2026-12-18', 1, 1, 3, 6.20, 'delivered', '2026-12-17 17:30:00', NULL, 1, 'regular', 'Tahini on side', 0),
(2, '2026-12-23', 1, 1, 3, 6.20, 'booked', '2026-12-22 19:20:00', NULL, 1, 'large', 'No feta please', 0),
-- Nadia Dec 2026 (sub 4, Ember Oak)
(3, '2026-12-12', 1, 1, 4, 9.80, 'delivered', '2026-12-11 19:00:00', NULL, 1, 'large', 'Extra smoky sauce', 0),
(3, '2026-12-19', 1, 1, 4, 8.20, 'delivered', '2026-12-18 18:45:00', NULL, 1, 'regular', NULL, 0),
(3, '2026-12-23', 1, 1, 4, 9.80, 'booked', '2026-12-22 20:30:00', NULL, 1, 'large', NULL, 0),
-- Add one missed delivery example & staff confirmation queue item
(1, '2026-12-20', 1, 1, 2, 8.90, 'missed', '2026-12-19 20:00:00', NULL, 1, 'regular', NULL, 0),
(1, '2026-12-22', 1, 1, 2, 7.90, 'delivered', '2026-12-21 18:00:00', NULL, 1, 'regular', NULL, 0);

-- Note: Amina's delivered meals in Dec = 8.90 + 8.90 + 7.90 + 6.50 + 7.90 + 7.90 = 48.00? Let's make sure exact sum matches our budget story!
-- Wait: 48.00 / (45.00 + 5.00) = 96.0% -> Approaching budget limit! Very vivid alert.

-- 16. Delivery Records (at most one per booking; only delivered/collected/partial charged)
INSERT INTO delivery_records (
    record_id, restaurant_id, menu_date, entry_no, booking_no,
    delivered_date, actual_cost, confirmation_status, qty_received, substitution_applied, notes, confirmed_by_user_id
) VALUES
(1, 1, '2026-11-24', 1, 1, '2026-11-24 12:35:00', 8.90, 'delivered', 1, NULL, 'Handed at Maple Dorm lobby', 5),
(2, 1, '2026-11-24', 2, 1, '2026-11-24 19:15:00', 7.90, 'collected', 1, NULL, 'Collected at counter', 5),
(3, 1, '2026-11-26', 1, 1, '2026-11-26 12:40:00', 9.20, 'delivered', 1, NULL, 'On time', 5),
(4, 1, '2026-12-03', 2, 1, '2026-12-03 12:30:00', 8.90, 'delivered', 1, NULL, 'Delivered warm', 5),
(5, 1, '2026-12-07', 1, 1, '2026-12-07 12:50:00', 8.90, 'delivered', 1, NULL, 'Butter omitted as requested', 5),
(6, 1, '2026-12-07', 2, 1, '2026-12-07 19:20:00', 7.90, 'collected', 1, NULL, 'Collected by resident', 5),
(7, 1, '2026-12-10', 2, 1, '2026-12-10 19:10:00', 6.50, 'delivered', 1, NULL, 'Substituted pine nuts omitted', 5),
(8, 1, '2026-12-17', 2, 1, '2026-12-17 12:45:00', 7.90, 'delivered', 1, NULL, 'Delivered warm', 5),
(9, 1, '2026-12-20', 1, 1, '2026-12-20 13:30:00', 0.00, 'missed', 0, NULL, 'Customer away during delivery window', 5),
(10, 1, '2026-12-22', 1, 1, '2026-12-22 12:35:00', 7.90, 'delivered', 1, NULL, 'Confirmed by staff', 5),
(11, 2, '2026-12-10', 1, 1, '2026-12-10 12:40:00', 6.20, 'delivered', 1, 'Dairy-free tahini herb drizzle', 'No feta included', 6),
(12, 2, '2026-12-18', 1, 1, '2026-12-18 12:35:00', 6.20, 'collected', 1, NULL, 'Collected at counter', 6),
(13, 3, '2026-12-12', 1, 1, '2026-12-12 19:25:00', 9.80, 'delivered', 1, NULL, 'Delivered hot', 7),
(14, 3, '2026-12-19', 1, 1, '2026-12-19 19:15:00', 8.20, 'delivered', 1, NULL, 'Delivered on schedule', 7);

-- 17. Meal Preparations (M:N Restaurant prepares Meal Item; wasted_qty is DERIVED = prepared_qty - actual_qty)
INSERT INTO meal_preparations (
    restaurant_id, item_id, prep_date, meal_slot, prep_mode,
    forecast_qty, prepared_qty, served_qty, actual_qty, leftover_qty, prep_status, notes
) VALUES
(1, 1, '2026-12-22', 'Lunch', 'batch', 24, 25, 22, 22, 3, 'completed', 'Slight over-prep due to rain'),
(1, 11, '2026-12-22', 'Lunch', 'batch', 28, 28, 27, 27, 1, 'completed', 'Very popular dish'),
(1, 4, '2026-12-23', 'Breakfast', 'hybrid', 14, 15, 12, 12, 3, 'completed', 'Morning service complete'),
(1, 1, '2026-12-23', 'Lunch', 'batch', 26, 26, 18, 18, 8, 'ready', 'Active lunch window'),
(1, 2, '2026-12-23', 'Dinner', 'batch', 20, 18, 0, 0, 0, 'in_progress', 'Simmering coconut base'),
(1, 5, '2026-12-23', 'Snacks', 'cook_to_order', 12, 10, 0, 0, 0, 'pending', 'Prepping roasted sweet potatoes'),
(2, 6, '2026-12-23', 'Lunch', 'batch', 22, 22, 15, 15, 7, 'ready', 'Fresh tahini batch'),
(3, 9, '2026-12-23', 'Dinner', 'batch', 20, 20, 0, 0, 0, 'in_progress', 'Slow smoking ribs since 2 PM');

-- 18. Invoices (one per subscription per billing month)
INSERT INTO invoices (invoice_id, subscription_id, billing_month, issued_date, due_date, status, notes) VALUES
(1, 1, '2026-11', '2026-11-30', '2026-12-05', 'paid', 'November 2026 monthly statement'),
(2, 2, '2026-12', '2026-12-22', '2026-12-31', 'partial', 'December 2026 running statement'),
(3, 3, '2026-12', '2026-12-22', '2026-12-31', 'unpaid', 'December 2026 vegetarian plan statement'),
(4, 4, '2026-12', '2026-12-22', '2026-12-31', 'unpaid', 'December 2026 smokehouse statement');

-- 19. Booking Adjustments
INSERT INTO booking_adjustments (
    adjustment_id, subscription_id, restaurant_id, menu_date, entry_no, booking_no,
    billing_month, adjustment_type, amount, reason, created_by_user_id
) VALUES
(1, 2, 1, '2026-12-10', 2, 1, '2026-12', 'discount', -2.50, 'Gold member 10% loyalty credit adjustment', 4),
(2, 1, NULL, NULL, NULL, NULL, '2026-11', 'discount', -2.00, 'Welcome membership perk', 4);

-- 20. Payments (with transaction refs and unique receipt numbers)
INSERT INTO payments (payment_id, invoice_id, amount, payment_date, payment_method, transaction_ref, receipt_no, notes) VALUES
(1, 1, 24.00, '2026-12-02 14:22:00', 'mobile_banking', 'TXN-NOV-884102', 'RCPT-2026-1101', 'Full settlement for November'),
(2, 2, 20.00, '2026-12-15 10:15:00', 'card', 'TXN-DEC-912304', 'RCPT-2026-1201', 'Partial mid-month payment');

-- 21. Customer Feedback (only for delivered meals, max 1 per delivery_record)
INSERT INTO feedback (
    feedback_id, record_id, customer_id, rating, taste_rating, freshness_rating, portion_rating,
    complaint_type, comment, restaurant_response, responded_at, created_at
) VALUES
(1, 1, 1, 5, 5, 5, 5, 'none', 'The honey garlic salmon was flaky, fragrant, and arrived piping hot!', 'Thank you Amina! Glad you loved the fresh fillet.', '2026-11-24 16:00:00', '2026-11-24 14:10:00'),
(2, 4, 1, 5, 5, 5, 4, 'none', 'Always consistent and super fresh asparagus.', 'We appreciate your steady feedback!', '2026-12-03 18:00:00', '2026-12-03 15:00:00'),
(3, 5, 1, 3, 4, 4, 2, 'insufficient_portion', 'Taste was lovely, though the herb rice portion felt smaller than usual.', NULL, NULL, '2026-12-07 14:20:00'),
(4, 11, 2, 5, 5, 5, 5, 'none', 'Appreciate remembering no feta! Tahini herb drizzle was amazing.', 'Happy to customize for you Rafiq!', '2026-12-10 17:30:00', '2026-12-10 14:00:00'),
(5, 13, 3, 5, 5, 4, 5, 'none', 'Tender smoky ribs and great charred corn.', NULL, NULL, '2026-12-12 21:00:00');

-- 22. Meal Issues (logged by staff or customers)
INSERT INTO meal_issues (
    issue_id, restaurant_id, menu_date, entry_no, booking_no, reported_by_user_id,
    issue_type, description, resolution_status, resolution_note
) VALUES
(1, 1, '2026-12-07', 1, 1, 5, 'portion_issue', 'Customer noted smaller rice scoop during peak lunch rush.', 'investigating', 'Rechecking standard portion ladle at plating station.'),
(2, 1, '2026-12-20', 1, 1, 5, 'late_delivery', 'Resident stepped out before arrival; meal marked missed and not charged.', 'resolved', 'Confirmed $0.00 charge on statement.');

-- 23. Notifications
INSERT INTO notifications (notification_id, customer_id, user_id, category, title, message, is_read) VALUES
(1, 1, 1, 'budget', 'Approaching Monthly Budget', 'You have used 96.0% of your $50.00 December meal budget ($48.00 spent, $2.00 remaining).', 0),
(2, 1, 1, 'menu_change', 'Menu Update: Dec 24 Festive Bowl', 'Coral Harbor Kitchen updated the Dec 24 menu with Honey Garlic Salmon and Basil Pesto Penne.', 0),
(3, 1, 1, 'payment', 'Payment Reminder', 'Your December invoice (#2) has an outstanding balance of $20.50 due on Dec 31, 2026.', 0),
(4, 2, 2, 'allergen', 'Allergen Reminder', 'Basil Pesto Pasta contains Tree Nuts (pine nuts). Alternatives are available on your calendar.', 0),
(5, 3, 3, 'booking', 'Upcoming Dinner Confirmed', 'Smoky BBQ Short Ribs is booked for tonight (Dec 23) from Ember Oak Smokehouse.', 1);

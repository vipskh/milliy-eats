-- Eats: restaurants and food delivery inside the same database as the taxi. A restaurant order is delivered by a Milliy Go courier: the
-- order points at a booking (a "delivery" class trip) and follows its status. All times are unix seconds, all money is whole so'm.
-- Every table and column is named eats_*, because `vendors` already holds the halls and studios.
--
-- Rules the database itself keeps (not only the code):
--   * an order has one of seven statuses; every change is logged in eats_order_events by a trigger; DELIVERED and CANCELLED are final
--   * total = subtotal + delivery_fee + service_fee + tip - discount, and never below zero
--   * the same checkout sent twice (same user and client_key) is one order
--   * a review is for a delivered order, one per order, 1 to 5 stars
--   * at most one selected address per customer
--   * a customer or a restaurant that has orders cannot be deleted (RESTRICT); a deleted menu item leaves the receipt intact
--   * a delivered order charges the restaurant its commission once, and the wallet balance follows the ledger by a trigger

-- ------------------------------------------------------------------ catalogue
CREATE TABLE eats_cuisines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name_uz TEXT NOT NULL,
  name_ru TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'restaurant',
  sort INTEGER NOT NULL DEFAULT 100,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
);
INSERT INTO eats_cuisines (code, name_uz, name_ru, icon, sort) VALUES
  ('uzbek', 'Milliy taomlar', 'Национальная кухня', 'dinner_dining', 10),
  ('kebab', 'Kabob va lavash', 'Кебаб и лаваш', 'lunch_dining', 20),
  ('pizza', 'Pitsa', 'Пицца', 'local_pizza', 30),
  ('burgers', 'Burgerlar', 'Бургеры', 'lunch_dining', 40),
  ('sushi', 'Sushi', 'Суши', 'set_meal', 50),
  ('pasta', 'Pasta', 'Паста', 'dinner_dining', 60),
  ('indian', 'Hind taomlari', 'Индийская кухня', 'ramen_dining', 70),
  ('mexican', 'Meksika taomlari', 'Мексиканская кухня', 'local_dining', 80),
  ('healthy', 'Sog‘lom ovqat', 'Здоровая еда', 'eco', 90),
  ('dessert', 'Shirinliklar', 'Десерты', 'cake', 100),
  ('coffee', 'Kofe', 'Кофе', 'coffee', 110),
  ('grocery', 'Oziq-ovqat do‘koni', 'Продукты', 'shopping_basket', 120);

CREATE TABLE eats_restaurants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  image TEXT NOT NULL DEFAULT '',
  logo TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  lat REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng REAL NOT NULL CHECK (lng BETWEEN -180 AND 180),
  time_min INTEGER NOT NULL DEFAULT 20 CHECK (time_min >= 0),
  time_max INTEGER NOT NULL DEFAULT 30,
  min_order INTEGER NOT NULL DEFAULT 0 CHECK (min_order >= 0),
  price_level INTEGER NOT NULL DEFAULT 2 CHECK (price_level BETWEEN 1 AND 3),
  opens_min INTEGER NOT NULL DEFAULT 600 CHECK (opens_min BETWEEN 0 AND 1439),     -- minutes after midnight, Tashkent
  closes_min INTEGER NOT NULL DEFAULT 1380 CHECK (closes_min BETWEEN 0 AND 1440),  -- smaller than opens_min: closes after midnight
  is_open INTEGER NOT NULL DEFAULT 1 CHECK (is_open IN (0, 1)),                    -- the restaurant's own pause switch
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),                -- the admin's switch
  commission_pct INTEGER NOT NULL DEFAULT 12 CHECK (commission_pct BETWEEN 0 AND 50),
  wallet_balance INTEGER NOT NULL DEFAULT 0,                                       -- kept by the trigger on eats_wallet_entries
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (time_max >= time_min)
);
CREATE INDEX eats_restaurants_geo ON eats_restaurants (lat, lng) WHERE is_active = 1;

CREATE TABLE eats_restaurant_cuisines (
  restaurant_id INTEGER NOT NULL REFERENCES eats_restaurants(id) ON DELETE CASCADE,
  cuisine_id INTEGER NOT NULL REFERENCES eats_cuisines(id) ON DELETE CASCADE,
  sort INTEGER NOT NULL DEFAULT 100,
  PRIMARY KEY (restaurant_id, cuisine_id)
);
CREATE INDEX eats_restaurant_cuisines_cuisine ON eats_restaurant_cuisines (cuisine_id);

CREATE TABLE eats_sections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  restaurant_id INTEGER NOT NULL REFERENCES eats_restaurants(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 100,
  UNIQUE (restaurant_id, title)
);

CREATE TABLE eats_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  restaurant_id INTEGER NOT NULL REFERENCES eats_restaurants(id) ON DELETE CASCADE,
  section_id INTEGER REFERENCES eats_sections(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL CHECK (price >= 0),
  image TEXT NOT NULL DEFAULT '',
  tag TEXT NOT NULL DEFAULT '',
  is_available INTEGER NOT NULL DEFAULT 1 CHECK (is_available IN (0, 1)),
  sort INTEGER NOT NULL DEFAULT 100
);
CREATE INDEX eats_items_restaurant ON eats_items (restaurant_id, section_id, sort);

-- A size (one is chosen, it may change the price) or an extra (any number, each adds its price).
CREATE TABLE eats_item_options (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL REFERENCES eats_items(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('size', 'extra')),
  title TEXT NOT NULL,
  price_delta INTEGER NOT NULL DEFAULT 0,
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  sort INTEGER NOT NULL DEFAULT 100
);
CREATE INDEX eats_item_options_item ON eats_item_options (item_id);

-- A deal. With a code: a promo code the customer types. Without one: shown on the restaurant's card and applied by itself.
-- restaurant_id NULL: valid at every restaurant.
CREATE TABLE eats_offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  restaurant_id INTEGER REFERENCES eats_restaurants(id) ON DELETE CASCADE,
  code TEXT,
  title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('percent', 'amount', 'free_delivery')),
  value INTEGER NOT NULL DEFAULT 0 CHECK (value >= 0),
  min_order INTEGER NOT NULL DEFAULT 0 CHECK (min_order >= 0),
  starts_at INTEGER,
  ends_at INTEGER,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  CHECK (kind <> 'percent' OR value BETWEEN 1 AND 100),
  CHECK (kind <> 'amount' OR value > 0),
  CHECK (starts_at IS NULL OR ends_at IS NULL OR starts_at <= ends_at)
);
CREATE UNIQUE INDEX eats_offers_code ON eats_offers (COALESCE(restaurant_id, 0), lower(code)) WHERE code IS NOT NULL;

-- ------------------------------------------------------------------ the customer's own data
CREATE TABLE eats_addresses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  lat REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng REAL NOT NULL CHECK (lng BETWEEN -180 AND 180),
  selected INTEGER NOT NULL DEFAULT 0 CHECK (selected IN (0, 1)),
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX eats_addresses_one_selected ON eats_addresses (user_id) WHERE selected = 1;

CREATE TABLE eats_favourites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id INTEGER NOT NULL REFERENCES eats_restaurants(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, restaurant_id)
);

-- ------------------------------------------------------------------ orders
-- PLACED (waiting for the restaurant) -> ACCEPTED (cooking) -> READY (a courier is looked for) -> ASSIGNED (a courier is coming)
-- -> PICKED (on the way) -> DELIVERED; CANCELLED from any open status.
CREATE TABLE eats_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT UNIQUE,                                   -- ME-1001..., set by the trigger below
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  restaurant_id INTEGER NOT NULL REFERENCES eats_restaurants(id) ON DELETE RESTRICT,
  booking_id INTEGER REFERENCES bookings(id) ON DELETE SET NULL,   -- the courier's delivery trip
  status TEXT NOT NULL DEFAULT 'PLACED' CHECK (status IN ('PLACED', 'ACCEPTED', 'READY', 'ASSIGNED', 'PICKED', 'DELIVERED', 'CANCELLED')),
  payment TEXT NOT NULL DEFAULT 'CASH' CHECK (payment IN ('CASH', 'WALLET')),
  subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
  delivery_fee INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  service_fee INTEGER NOT NULL DEFAULT 0 CHECK (service_fee >= 0),
  tip INTEGER NOT NULL DEFAULT 0 CHECK (tip >= 0),
  discount INTEGER NOT NULL DEFAULT 0 CHECK (discount >= 0),
  total INTEGER NOT NULL CHECK (total >= 0),
  offer_id INTEGER REFERENCES eats_offers(id) ON DELETE SET NULL,
  address TEXT NOT NULL,
  address_details TEXT NOT NULL DEFAULT '',
  lat REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng REAL NOT NULL CHECK (lng BETWEEN -180 AND 180),
  distance_m INTEGER NOT NULL DEFAULT 0 CHECK (distance_m >= 0),
  note TEXT NOT NULL DEFAULT '',
  utensils INTEGER NOT NULL DEFAULT 0 CHECK (utensils BETWEEN 0 AND 9),
  client_key TEXT,
  cancel_reason TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  accepted_at INTEGER,
  ready_at INTEGER,
  picked_at INTEGER,
  delivered_at INTEGER,
  cancelled_at INTEGER,
  CHECK (total = subtotal + delivery_fee + service_fee + tip - discount)
);
CREATE UNIQUE INDEX eats_orders_client_key ON eats_orders (user_id, client_key) WHERE client_key IS NOT NULL;
CREATE INDEX eats_orders_user ON eats_orders (user_id, id DESC);
CREATE INDEX eats_orders_restaurant ON eats_orders (restaurant_id, status);
CREATE INDEX eats_orders_booking ON eats_orders (booking_id) WHERE booking_id IS NOT NULL;

-- What was ordered, as the customer saw it: the name and price stay as they were when the menu changes.
CREATE TABLE eats_order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES eats_orders(id) ON DELETE CASCADE,
  item_id INTEGER REFERENCES eats_items(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  options TEXT NOT NULL DEFAULT '',
  unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
  qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 50)
);
CREATE INDEX eats_order_items_order ON eats_order_items (order_id);

CREATE TABLE eats_order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES eats_orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('PLACED', 'ACCEPTED', 'READY', 'ASSIGNED', 'PICKED', 'DELIVERED', 'CANCELLED')),
  at INTEGER NOT NULL
);
CREATE INDEX eats_order_events_order ON eats_order_events (order_id, id);

-- The restaurant and the customer of a review are those of the order.
CREATE TABLE eats_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL UNIQUE REFERENCES eats_orders(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  text TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

-- The restaurant's wallet: what it owes the platform (commission, negative) and what it paid in (top-ups, positive).
CREATE TABLE eats_wallet_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  restaurant_id INTEGER NOT NULL REFERENCES eats_restaurants(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL CHECK (kind IN ('topup', 'commission', 'commission_reversal', 'adjustment')),
  amount INTEGER NOT NULL CHECK (amount <> 0),
  order_id INTEGER REFERENCES eats_orders(id) ON DELETE SET NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX eats_wallet_one_per_order ON eats_wallet_entries (order_id, kind) WHERE order_id IS NOT NULL;
CREATE INDEX eats_wallet_restaurant ON eats_wallet_entries (restaurant_id, id DESC);

-- ------------------------------------------------------------------ triggers
-- the number and the first line of the history
CREATE TRIGGER eats_orders_created AFTER INSERT ON eats_orders
BEGIN
  UPDATE eats_orders SET number = 'ME-' || (1000 + NEW.id) WHERE id = NEW.id;
  INSERT INTO eats_order_events (order_id, status, at) VALUES (NEW.id, NEW.status, NEW.created_at);
END;

-- DELIVERED and CANCELLED are final
CREATE TRIGGER eats_orders_final BEFORE UPDATE OF status ON eats_orders
WHEN OLD.status IN ('DELIVERED', 'CANCELLED') AND NEW.status <> OLD.status
BEGIN
  SELECT RAISE(ABORT, 'a delivered or cancelled order cannot change status');
END;

-- every status change is one line of the history
CREATE TRIGGER eats_orders_status AFTER UPDATE OF status ON eats_orders
WHEN NEW.status <> OLD.status
BEGIN
  INSERT INTO eats_order_events (order_id, status, at) VALUES (NEW.id, NEW.status, CAST(strftime('%s', 'now') AS INTEGER));
END;

-- a delivered order charges the restaurant its commission on the food (once: eats_wallet_one_per_order)
CREATE TRIGGER eats_orders_commission AFTER UPDATE OF status ON eats_orders
WHEN NEW.status = 'DELIVERED' AND OLD.status <> 'DELIVERED'
BEGIN
  INSERT INTO eats_wallet_entries (restaurant_id, kind, amount, order_id, note, created_at)
  SELECT NEW.restaurant_id, 'commission', -((NEW.subtotal * r.commission_pct + 50) / 100), NEW.id, COALESCE(NEW.number, ''), CAST(strftime('%s', 'now') AS INTEGER)
  FROM eats_restaurants r
  WHERE r.id = NEW.restaurant_id AND (NEW.subtotal * r.commission_pct + 50) / 100 > 0;
END;

-- the balance follows the ledger
CREATE TRIGGER eats_wallet_apply AFTER INSERT ON eats_wallet_entries
BEGIN
  UPDATE eats_restaurants SET wallet_balance = wallet_balance + NEW.amount WHERE id = NEW.restaurant_id;
END;

-- only a delivered order can be reviewed
CREATE TRIGGER eats_reviews_delivered BEFORE INSERT ON eats_reviews
WHEN NOT EXISTS (SELECT 1 FROM eats_orders o WHERE o.id = NEW.order_id AND o.status = 'DELIVERED')
BEGIN
  SELECT RAISE(ABORT, 'only a delivered order can be reviewed');
END;

-- ------------------------------------------------------------------ reports
-- stars and the number of reviews of each restaurant
CREATE VIEW eats_ratings AS
SELECT r.id AS restaurant_id, COUNT(v.id) AS review_count, ROUND(AVG(v.rating), 2) AS rating_avg
FROM eats_restaurants r
LEFT JOIN eats_orders o ON o.restaurant_id = r.id
LEFT JOIN eats_reviews v ON v.order_id = o.id
GROUP BY r.id;

-- food sold per restaurant per day (Tashkent time is UTC+5)
CREATE VIEW eats_daily_revenue AS
SELECT restaurant_id, date(delivered_at + 18000, 'unixepoch') AS day, COUNT(*) AS orders, SUM(subtotal) AS revenue, CAST(ROUND(AVG(subtotal)) AS INTEGER) AS avg_order
FROM eats_orders
WHERE status = 'DELIVERED' AND delivered_at IS NOT NULL
GROUP BY restaurant_id, day;

-- orders still in progress, with who is cooking, who is carrying and who is waiting
CREATE VIEW eats_open_orders AS
SELECT o.id, o.number, o.user_id, u.phone AS customer_phone, o.restaurant_id, r.name AS restaurant_name, o.status, o.total, o.created_at,
       b.driver_id AS courier_id, b.status AS booking_status
FROM eats_orders o
JOIN eats_restaurants r ON r.id = o.restaurant_id
JOIN users u ON u.id = o.user_id
LEFT JOIN bookings b ON b.id = o.booking_id
WHERE o.status NOT IN ('DELIVERED', 'CANCELLED');

-- how long each stage of a delivered order took, in minutes
CREATE VIEW eats_stage_minutes AS
SELECT id AS order_id, number, restaurant_id,
       ROUND((accepted_at - created_at) / 60.0, 1) AS wait_for_restaurant,
       ROUND((ready_at - accepted_at) / 60.0, 1) AS cooking,
       ROUND((delivered_at - ready_at) / 60.0, 1) AS courier
FROM eats_orders
WHERE status = 'DELIVERED' AND accepted_at IS NOT NULL AND ready_at IS NOT NULL AND delivered_at IS NOT NULL;

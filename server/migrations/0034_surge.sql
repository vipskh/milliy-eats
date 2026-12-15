-- Prices that follow demand (Yandex's "surge"). Demand is counted in pins: a passenger who opened the app and set his pickup (or asked
-- for prices) without ordering yet, one per person; supply in free drivers near. pins also keeps the coefficient a passenger was shown, so
-- the order he makes within surge_lock_s gets the same. surge_cells keeps each ~2 km square's coefficient: it rises at once and falls by
-- 0.1 a step after surge_hold_s. bookings.surge is the coefficient the trip is priced with. Off until surge_on is set (the app shows it).
CREATE TABLE pins (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  at INTEGER NOT NULL,
  booked INTEGER NOT NULL DEFAULT 0,
  quote_surge REAL,
  quote_at INTEGER,
  quote_lat REAL,
  quote_lng REAL
);
CREATE INDEX pins_at ON pins (at);
CREATE TABLE surge_cells (
  cell TEXT PRIMARY KEY,
  value REAL NOT NULL,
  at INTEGER NOT NULL
);
ALTER TABLE bookings ADD COLUMN surge REAL NOT NULL DEFAULT 1;
INSERT OR IGNORE INTO settings (key, value) VALUES
  ('surge_on', '0'),
  ('surge_max', '2'),
  ('surge_k', '0.4'),
  ('surge_radius_km', '3'),
  ('pin_ttl_s', '600'),
  ('surge_hold_s', '60'),
  ('surge_lock_s', '300');

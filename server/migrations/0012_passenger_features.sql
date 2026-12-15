-- Promo codes, tips and rating tags, scheduled rides, the inbox, lost items, the passenger's own data kept on the server, and photos.

ALTER TABLE bookings ADD COLUMN promo_code TEXT NOT NULL DEFAULT '';
ALTER TABLE bookings ADD COLUMN discount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN tip INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN rating_tags TEXT NOT NULL DEFAULT '[]';
ALTER TABLE bookings ADD COLUMN rating_comment TEXT NOT NULL DEFAULT '';

-- A promo code: pct (percent of the fare, at most cap so'm when cap > 0) or amount_off (so'm). 0 means "no limit" for the limits.
CREATE TABLE promos (
  code TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  pct INTEGER NOT NULL DEFAULT 0,
  amount_off INTEGER NOT NULL DEFAULT 0,
  cap INTEGER NOT NULL DEFAULT 0,
  min_fare INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER NOT NULL DEFAULT 0,
  per_user INTEGER NOT NULL DEFAULT 1,
  starts_at INTEGER NOT NULL DEFAULT 0,
  ends_at INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE promo_uses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  booking_id INTEGER NOT NULL,
  discount INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX promo_uses_code ON promo_uses (code, user_id);
INSERT INTO promos (code, title, pct, cap, per_user) VALUES ('MILLIY10', 'Birinchi safar: 10% chegirma', 10, 15000, 1);

-- A ride booked for later: it becomes a normal booking (and is offered to drivers) a while before its time.
CREATE TABLE scheduled_rides (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  passenger_id INTEGER NOT NULL REFERENCES users(id),
  car_model_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  body TEXT NOT NULL,
  est_fare INTEGER,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'RELEASED', 'CANCELLED', 'FAILED')),
  booking_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX scheduled_due ON scheduled_rides (status, at);

-- Messages for a person (a receipt, a reply to a lost item, a note from the admin).
CREATE TABLE inbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'info',
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  booking_id INTEGER,
  created_at INTEGER NOT NULL,
  read_at INTEGER
);
CREATE INDEX inbox_user ON inbox (user_id, id DESC);

CREATE TABLE lost_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  booking_id INTEGER NOT NULL REFERENCES bookings(id),
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'found', 'closed')),
  reply TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX lost_items_user ON lost_items (user_id, id DESC);

-- The passenger's saved places, trusted contacts and preferences: kept here so that a new phone has them. v is JSON.
CREATE TABLE user_data (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  k TEXT NOT NULL,
  v TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, k)
);

-- A driver's face and car pictures (base64, a few hundred KB at most).
CREATE TABLE photos (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('face', 'car')),
  mime TEXT NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind)
);

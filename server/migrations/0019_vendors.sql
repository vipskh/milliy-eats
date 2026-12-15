-- Vendors: businesses that pay a monthly subscription to be listed in the app (wedding halls now, pharmacies next). A vendor is listed
-- while `sub_until` is in the future. A hall has days that are taken (set by the hall) and bookings of the passengers.
CREATE TABLE vendors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('hall', 'pharmacy')),
  name TEXT NOT NULL,
  district TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  about TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL DEFAULT 0,
  capacity INTEGER NOT NULL DEFAULT 0,
  hours TEXT NOT NULL DEFAULT '',
  lat REAL, lng REAL,
  top INTEGER NOT NULL DEFAULT 0,
  tint TEXT NOT NULL DEFAULT '#D9E8A8',
  sub_until INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX vendors_kind ON vendors (kind, enabled, sub_until);

-- Days the hall has taken itself (yyyy-mm-dd).
CREATE TABLE vendor_busy (
  vendor_id INTEGER NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  PRIMARY KEY (vendor_id, day)
);

-- A passenger's booking of a hall for the days from_day .. to_day. It is held (pending) until the hall confirms; a pending booking that
-- nobody answered in 24 hours expires and the days are free again.
CREATE TABLE hall_bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vendor_id INTEGER NOT NULL REFERENCES vendors(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  from_day TEXT NOT NULL,
  to_day TEXT NOT NULL,
  guests INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'rejected', 'cancelled', 'expired')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX hall_bookings_vendor ON hall_bookings (vendor_id, status);
CREATE INDEX hall_bookings_user ON hall_bookings (user_id, id DESC);

INSERT INTO vendors (kind, name, district, address, phone, about, price, capacity, hours, lat, lng, top, tint, sub_until, created_at) VALUES
  ('hall', 'Registon Saroyi', 'Yunusobod', 'Yunusobod tumani, 5-kvartal', '998901112233', 'Katta zal, sahna va yoritgich. Faqat zal beriladi: ovqat, ichimlik va xizmatchilarni o‘zingiz olib kelasiz.', 11000000, 600, '10:00 – 24:00', 41.3557, 69.2897, 1, '#D9E8A8', CAST(strftime('%s', 'now') AS INTEGER) + 31536000, CAST(strftime('%s', 'now') AS INTEGER)),
  ('hall', 'Nur Palace', 'Chilonzor', 'Chilonzor tumani, Bunyodkor ko‘chasi', '998902223344', 'Ovqat, ichimlik va ofitsiantlar narxga kiradi. Avtoturargoh va kuyov-kelin xonasi bor.', 45000000, 400, '10:00 – 23:00', 41.2751, 69.2041, 0, '#CFE0F2', CAST(strftime('%s', 'now') AS INTEGER) + 31536000, CAST(strftime('%s', 'now') AS INTEGER)),
  ('hall', 'Gulshan', 'Mirzo Ulug‘bek', 'Mirzo Ulug‘bek tumani, Ziyolilar ko‘chasi', '998903334455', 'Ixcham zal. Faqat zal ijarasi, qolganini o‘zingiz olib kelasiz.', 9000000, 300, '11:00 – 23:00', 41.3395, 69.3341, 0, '#F2D9D2', CAST(strftime('%s', 'now') AS INTEGER) + 31536000, CAST(strftime('%s', 'now') AS INTEGER));

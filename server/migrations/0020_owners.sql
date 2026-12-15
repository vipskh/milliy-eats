-- Hall owners: a person signs in with the phone (role "owner"), adds halls and runs them (data, pictures, taken days, bookings). A new hall
-- is listed at once with a free trial; after it the monthly subscription is taken from the owner's wallet, which he tops up through Click.
ALTER TABLE vendors ADD COLUMN owner_id INTEGER REFERENCES users(id);
ALTER TABLE vendors ADD COLUMN landmark TEXT NOT NULL DEFAULT '';
ALTER TABLE vendors ADD COLUMN phone2 TEXT NOT NULL DEFAULT '';
-- what the price includes: a JSON list of ids of HALL_SERVICES (lib.js)
ALTER TABLE vendors ADD COLUMN services TEXT NOT NULL DEFAULT '[]';
CREATE INDEX vendors_owner ON vendors (owner_id);

-- The pictures of a vendor (base64 in D1 until there is R2); the one with the lowest sort is the cover.
CREATE TABLE vendor_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vendor_id INTEGER NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  data TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX vendor_photos_vendor ON vendor_photos (vendor_id, sort, id);

-- Wallet top-ups through Click (SHOP API: Click asks /click/prepare, then /click/complete). The wallet is the person's users.wallet.
CREATE TABLE click_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'prepared', 'paid', 'cancelled')),
  click_trans_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX click_payments_user ON click_payments (user_id, id DESC);

-- The subscription of one hall for 30 days (so'm), and the free days of a new hall.
INSERT INTO settings (key, value) VALUES ('hall_sub_price', '300000'), ('hall_trial_days', '14') ON CONFLICT(key) DO NOTHING;

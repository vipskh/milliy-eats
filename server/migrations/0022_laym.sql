-- Laym: the passenger's bonus. A trip paid by card (for now: from the wallet, which is topped up by card through Click) gives back
-- `laym_pct` of what was paid as laym; laym pays up to `laym_max_pct` of a later trip paid by card (1 laym = 1 so'm, made up to the
-- driver by the platform, like a promo discount). New passengers may get `laym_welcome`. Replaces promo codes in the app.
ALTER TABLE users ADD COLUMN laym INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN use_laym INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN laym_used INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN laym_earned INTEGER NOT NULL DEFAULT 0;

CREATE TABLE laym_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('earn', 'spend', 'welcome', 'admin')),
  booking_id INTEGER,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX laym_ledger_user ON laym_ledger (user_id, id DESC);

INSERT INTO settings (key, value) VALUES ('laym_pct', '10'), ('laym_max_pct', '99'), ('laym_welcome', '0') ON CONFLICT(key) DO NOTHING;

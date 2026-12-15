-- Money: the driver's balance (what he owes or is owed: commission, promo discounts the platform makes up, wallet trips, payouts) and
-- the passenger's wallet (topped up at the office / by the admin, spent on trips). Every change is a ledger row; the balance is kept
-- next to it so that it can be checked at once.
ALTER TABLE users ADD COLUMN wallet INTEGER NOT NULL DEFAULT 0;
ALTER TABLE drivers ADD COLUMN balance INTEGER NOT NULL DEFAULT 0;

CREATE TABLE ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account TEXT NOT NULL CHECK (account IN ('driver', 'passenger')),
  user_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL,
  kind TEXT NOT NULL,
  booking_id INTEGER,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX ledger_user ON ledger (account, user_id, id DESC);

-- Safety alerts for the Support website (src/safety.js): a passenger's SOS, or a RideCheck question left unanswered for 5 minutes.
-- An operator takes one ("Men olaman") and closes it with a note of what was done.
CREATE TABLE safety_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,                     -- 'sos' | 'ridecheck'
  detail TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',    -- 'open' | 'taken' | 'resolved'
  staff_id INTEGER,
  note TEXT NOT NULL DEFAULT '',
  sms INTEGER NOT NULL DEFAULT 0,         -- texts that went to the trusted contacts
  created_at INTEGER NOT NULL,
  taken_at INTEGER,
  resolved_at INTEGER
);
CREATE INDEX safety_alerts_status ON safety_alerts (status, id);

-- RideCheck asks again every 10 s until answered: when it last pushed
ALTER TABLE bookings ADD COLUMN rc_pushed_at INTEGER;

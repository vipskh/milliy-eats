-- Share trip: a booking gets a secret token, and anyone with the link sees the trip live (/t/<token>) until it has been over for an hour.
ALTER TABLE bookings ADD COLUMN share_token TEXT;
CREATE UNIQUE INDEX bookings_share ON bookings (share_token) WHERE share_token IS NOT NULL;

-- Safety reports from a passenger or a driver (what felt wrong); the admin reads them and marks them done.
CREATE TABLE reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('passenger', 'driver')),
  booking_id INTEGER REFERENCES bookings(id),
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'done')),
  created_at INTEGER NOT NULL
);
CREATE INDEX reports_status ON reports (status, id DESC);

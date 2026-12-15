-- Chat between the passenger and the driver of a booking. Each side has a read pointer, so the other side's unread count is a query.
CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  from_role TEXT NOT NULL CHECK (from_role IN ('passenger', 'driver')),
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX messages_booking ON messages (booking_id, id);
ALTER TABLE bookings ADD COLUMN passenger_read_id INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN driver_read_id INTEGER NOT NULL DEFAULT 0;

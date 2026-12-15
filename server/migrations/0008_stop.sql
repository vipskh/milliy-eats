-- A stop on the way (Add stop): the passenger can ask the driver to call at one place before the destination. The fixed price counts the
-- whole road, pickup -> stop -> destination.
ALTER TABLE bookings ADD COLUMN via_lat REAL;
ALTER TABLE bookings ADD COLUMN via_lng REAL;
ALTER TABLE bookings ADD COLUMN via_text TEXT NOT NULL DEFAULT '';

-- The driver app: the driver's rating of a passenger, and the documents the admin checks (a JSON list of {label, ok, detail}).
ALTER TABLE bookings ADD COLUMN passenger_rating INTEGER CHECK (passenger_rating BETWEEN 1 AND 5);
ALTER TABLE drivers ADD COLUMN documents TEXT NOT NULL DEFAULT '[]';
CREATE INDEX bookings_driver_done ON bookings (driver_id, finished_at) WHERE status = 'COMPLETED';

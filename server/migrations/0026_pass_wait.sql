-- A booking's own free waiting at the pickup (seconds; NULL = the free_wait_s setting). Milliy Pass members get pass_wait_s on a ride
-- they booked ahead.
ALTER TABLE bookings ADD COLUMN free_wait_s INTEGER;
INSERT INTO settings (key, value) VALUES ('pass_wait_s', '900') ON CONFLICT(key) DO NOTHING;

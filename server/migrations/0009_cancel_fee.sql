-- Cancellation fee: a passenger who cancels after the driver has arrived, or later than cancel_free_s after the driver accepted, pays
-- cancel_fee (so'm) for the driver's time. The fee is the driver's (no commission) and is shown in his earnings.
ALTER TABLE bookings ADD COLUMN cancel_fee INTEGER NOT NULL DEFAULT 0;
INSERT INTO settings (key, value) VALUES ('cancel_fee', '5000'), ('cancel_free_s', '120');

-- Trusted contacts: how many got an SMS when the trip started (Milliy Pass, auto-share on), and when the passenger last asked for help.
ALTER TABLE bookings ADD COLUMN contacts_sms INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN sos_at INTEGER;

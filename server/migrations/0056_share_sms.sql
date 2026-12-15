-- Share my trip by SMS: when the passenger last texted the trip's live link to his trusted contacts (once in two minutes)
ALTER TABLE bookings ADD COLUMN share_sms_at INTEGER;

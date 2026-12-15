-- RideCheck: during a trip the server looks every minute (the booking's alarm in taxi-live) for a long unexpected stop, a trip far longer
-- than expected, or the driver's phone gone quiet, and asks the passenger "Is everything OK?" (push + the app's sheet). "I need help"
-- is the SOS; no answer in 5 minutes goes to the admin's safety reports.
ALTER TABLE bookings ADD COLUMN rc_lat REAL;          -- where the car last moved (the stop is measured from here)
ALTER TABLE bookings ADD COLUMN rc_lng REAL;
ALTER TABLE bookings ADD COLUMN rc_at INTEGER;        -- since when it has been within RC_STILL_M of it
ALTER TABLE bookings ADD COLUMN rc_kind TEXT;         -- the last question: 'stop' | 'long' | 'signal'
ALTER TABLE bookings ADD COLUMN rc_asked_at INTEGER;  -- asked and not answered yet (NULL once answered)
ALTER TABLE bookings ADD COLUMN rc_answer TEXT;       -- 'ok' | 'help' | 'none' (no answer: reported)
ALTER TABLE bookings ADD COLUMN rc_quiet_until INTEGER; -- after "OK" nothing is asked again before this

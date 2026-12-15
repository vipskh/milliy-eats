-- Fares like Yandex Go: km and the trip's minutes (Yandex's time with traffic, from the passenger's phone, when believable), a booked-
-- ahead ride costs more, waiting at the pickup has its own price, and Milliy Pass gets its perks.
ALTER TABLE car_models ADD COLUMN per_min_drive INTEGER NOT NULL DEFAULT 0;   -- so'm per minute of the trip (0 = km only)
ALTER TABLE bookings ADD COLUMN pass_member INTEGER NOT NULL DEFAULT 0;      -- a Milliy Pass member ordered it (no cancel fee, longer free wait, first offers)
ALTER TABLE bookings ADD COLUMN route_src TEXT;
ALTER TABLE bookings ADD COLUMN wait_per_min INTEGER;                        -- this order's price of a waiting minute (NULL = the setting): more on a ride booked ahead                               -- where the estimate's km came from: yandex / osrm / line
INSERT INTO settings (key, value) VALUES
  ('schedule_markup_pct', '20'),     -- a ride booked ahead costs this much more
  ('wait_per_min', '500'),           -- so'm per minute of waiting at the pickup after the free minutes
  ('wait_per_min_ahead', '2500'),    -- the same on a ride booked ahead (the driver came at the time asked for)
  ('pass_wait_now_s', '300'),        -- a member's free waiting on an ordinary ride
  ('pass_year_price', '279000'),     -- the yearly Milliy Pass
  ('pass_year_days', '365')
ON CONFLICT(key) DO NOTHING;

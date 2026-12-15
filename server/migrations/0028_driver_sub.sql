-- Drivers pay a subscription instead of a commission: a day, a week or a month, on Click's page. Only a driver with a running
-- subscription goes online and gets offers. The end is kept
-- in server time (a phone's clock can be set to anything). A newly verified driver gets driver_trial_days free.
ALTER TABLE drivers ADD COLUMN sub_until INTEGER NOT NULL DEFAULT 0;
INSERT INTO settings (key, value) VALUES
  ('driver_subs', '1'),            -- 1: subscriptions, no commission; 0: the old commission
  ('driver_sub_day', '15000'),
  ('driver_sub_week', '80000'),
  ('driver_sub_month', '299900'),
  ('driver_trial_days', '7')
ON CONFLICT(key) DO NOTHING;
-- the drivers already approved start with the free days from now
UPDATE drivers SET sub_until = CAST(strftime('%s', 'now') AS INTEGER) + 7 * 86400 WHERE verified = 1 AND sub_until = 0;

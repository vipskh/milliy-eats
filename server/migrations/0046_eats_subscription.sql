-- Restaurants pay a subscription (a week or a month, as the drivers do), not a commission (the owner's decision, 2026-12-12).
-- The owner's subscription runs until users.eats_sub_until (one for all his restaurants); while it runs they are shown and take
-- orders. The free days come once (eats_trial_used), when his first restaurant is approved.
ALTER TABLE users ADD COLUMN eats_sub_until INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN eats_trial_used INTEGER NOT NULL DEFAULT 0;
-- no commission any more: the trigger on DELIVERED writes nothing at 0 %
UPDATE eats_restaurants SET commission_pct = 0;
-- the owners already selling are not shut the day this comes: their free days start now
UPDATE users SET eats_sub_until = CAST(strftime('%s', 'now') AS INTEGER) + 14 * 86400, eats_trial_used = 1
  WHERE id IN (SELECT owner_id FROM eats_restaurants WHERE owner_id IS NOT NULL);

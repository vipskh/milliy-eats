-- Milliy Biznes: one monthly subscription for the owner (as the driver's), instead of one for each hall or studio. While it runs all his
-- places are listed, as many as he adds. An owner gets the free days once, with his first place.
ALTER TABLE users ADD COLUMN biz_sub_until INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN biz_trial_used INTEGER NOT NULL DEFAULT 0;

-- the owners there are: the longest of their places' subscriptions (paid or the trial) carries over, so nobody loses a day
UPDATE users
SET biz_sub_until = (SELECT MAX(sub_until) FROM vendors WHERE vendors.owner_id = users.id),
    biz_trial_used = 1
WHERE id IN (SELECT owner_id FROM vendors WHERE owner_id IS NOT NULL);

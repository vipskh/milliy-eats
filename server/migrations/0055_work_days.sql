-- A restaurant's working days: a bit a day, Monday 1, Tuesday 2 ... Sunday 64 (127: every day, as before). Its hours (opens_min,
-- closes_min) are the same on each of them; a night past midnight belongs to the day it began (src/eats.js isOpenNow).
ALTER TABLE eats_restaurants ADD COLUMN work_days INTEGER NOT NULL DEFAULT 127 CHECK (work_days BETWEEN 1 AND 127);

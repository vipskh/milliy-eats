-- Halls and studios (Milliy Biznes) are checked by the admin before customers see them, as restaurants are: a new one is 'pending';
-- 'rejected' comes with the reason (review_note) and goes back to 'pending' when the owner edits it. The places already listed stay.
ALTER TABLE vendors ADD COLUMN review TEXT NOT NULL DEFAULT 'approved' CHECK (review IN ('pending', 'approved', 'rejected'));
ALTER TABLE vendors ADD COLUMN review_note TEXT NOT NULL DEFAULT '';

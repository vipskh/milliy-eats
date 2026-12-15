-- A lost item is a Support chat too (src/inbox.js lostCreate): the operators see it in their queue with the ride and the driver, and the
-- driver is asked at once (a push with "Topdim" / "Topmadim", and a card in the driver app until answered).
ALTER TABLE lost_items ADD COLUMN chat_id INTEGER;
ALTER TABLE lost_items ADD COLUMN driver_answer TEXT;          -- 'found' | 'not_found'
ALTER TABLE lost_items ADD COLUMN driver_note TEXT NOT NULL DEFAULT '';
ALTER TABLE lost_items ADD COLUMN driver_answered_at INTEGER;
ALTER TABLE lost_items ADD COLUMN driver_notified_at INTEGER;

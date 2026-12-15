-- Restaurants opened by their owners in Milliy Biznes: the owner applies, the admin approves (until then is_active = 0, so customers
-- do not see it), and the pictures the owner takes on his phone (cover, logo, dishes) are kept here like the halls' (vendor_photos).
ALTER TABLE eats_restaurants ADD COLUMN review TEXT NOT NULL DEFAULT 'approved' CHECK (review IN ('pending', 'approved', 'rejected'));
ALTER TABLE eats_restaurants ADD COLUMN review_note TEXT NOT NULL DEFAULT '';

CREATE TABLE eats_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  restaurant_id INTEGER NOT NULL REFERENCES eats_restaurants(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX eats_photos_restaurant ON eats_photos (restaurant_id);

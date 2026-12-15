-- The customer's note on one dish ("piyozsiz", "sous alohida"): Milliy's item sheet asks for it ("Special instructions", up to 120
-- characters); it goes with the line to the restaurant (Milliy Biznes shows it on the order) and to the admin.
ALTER TABLE eats_order_items ADD COLUMN note TEXT NOT NULL DEFAULT '';

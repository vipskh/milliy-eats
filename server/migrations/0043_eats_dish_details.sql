-- What Milliy's Eats screens show about a dish and a restaurant beyond the name and the price: calories and the diet marks of a dish
-- (v vegetarian, vg vegan, gf gluten-free, sp spicy; space separated, as the app keeps them), and whether a restaurant is halal.
-- The owner sets them in Milliy Biznes; the restaurant's diet filter (Vegetarian, Vegan, Gluten-free, Halal) comes from them.
ALTER TABLE eats_items ADD COLUMN kcal INTEGER NOT NULL DEFAULT 0 CHECK (kcal BETWEEN 0 AND 5000);
ALTER TABLE eats_items ADD COLUMN flags TEXT NOT NULL DEFAULT '';
ALTER TABLE eats_restaurants ADD COLUMN halal INTEGER NOT NULL DEFAULT 0 CHECK (halal IN (0, 1));

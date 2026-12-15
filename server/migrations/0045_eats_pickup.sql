-- Pickup: the customer comes for the food himself (Milliy's Eats has "Delivery / Pickup" at the top). A restaurant says it allows it
-- (Milliy Biznes, the admin); a pickup order has no delivery fee and no courier: PLACED -> ACCEPTED -> READY -> DELIVERED, the last step
-- the restaurant's ("the customer took it").
ALTER TABLE eats_restaurants ADD COLUMN pickup INTEGER NOT NULL DEFAULT 0 CHECK (pickup IN (0, 1));
ALTER TABLE eats_orders ADD COLUMN mode TEXT NOT NULL DEFAULT 'delivery' CHECK (mode IN ('delivery', 'pickup'));

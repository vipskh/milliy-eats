-- A driver approved for more than one kind (a taxi, deliveries, cargo) chooses which of them he takes orders in now (the chips on his
-- home screen): off = 1 is an approved kind he has switched off for a while. Offers, the cars counted near a quote and the chained
-- orders only look at the kinds that are on.
ALTER TABLE driver_classes ADD COLUMN off INTEGER NOT NULL DEFAULT 0;

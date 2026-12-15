-- Yandex Go style pricing: with a destination the fare is fixed when the order is made (est_fare) and the passenger pays exactly that,
-- however the trip goes; only the waiting at the pickup beyond the free minutes is added. Without a destination the taximeter decides.
-- fixed_price 0 gives the pure taximeter back for every order.
INSERT INTO settings (key, value) VALUES
  ('fixed_price', '1'),      -- 1: the price shown at the order is the price; 0: the taximeter decides
  ('free_wait_s', '180');    -- waiting at the pickup is free for this long, then charged per minute

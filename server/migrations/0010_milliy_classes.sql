-- The ride classes are Milliy's (like Yandex Go's: a class, not a car model). The six Uzbek models are replaced: drivers and bookings that
-- had one move to the nearest class. Tariffs are placeholders in so'm: set the real ones in the admin panel.
INSERT INTO car_models (id, name, seats, start_fee, per_km, per_min_wait, min_fare, sort) VALUES
  ('go', 'Go', 4, 4000, 1500, 300, 8000, 10),
  ('saver', 'Wait & Save', 4, 3500, 1300, 250, 7000, 20),
  ('green', 'Green', 4, 4200, 1600, 320, 8500, 30),
  ('comfort', 'Comfort', 4, 5000, 1900, 380, 10000, 40),
  ('xl', 'XL', 6, 6000, 2300, 450, 12000, 50),
  ('black', 'Black', 4, 8000, 3200, 600, 18000, 60),
  ('blacksuv', 'Black SUV', 6, 10000, 4000, 750, 22000, 70),
  ('exotic', 'Exotic', 2, 25000, 9000, 1500, 60000, 80),
  ('moto', 'Moto', 1, 2500, 900, 200, 5000, 90),
  ('bike', 'E-Bike', 1, 2000, 700, 150, 4000, 100);

UPDATE drivers SET car_model_id = CASE car_model_id
  WHEN 'matiz' THEN 'saver' WHEN 'spark' THEN 'saver' WHEN 'nexia' THEN 'go' WHEN 'cobalt' THEN 'go'
  WHEN 'gentra' THEN 'comfort' WHEN 'nexia3' THEN 'comfort' ELSE car_model_id END;
UPDATE bookings SET car_model_id = CASE car_model_id
  WHEN 'matiz' THEN 'saver' WHEN 'spark' THEN 'saver' WHEN 'nexia' THEN 'go' WHEN 'cobalt' THEN 'go'
  WHEN 'gentra' THEN 'comfort' WHEN 'nexia3' THEN 'comfort' ELSE car_model_id END;
DELETE FROM car_models WHERE id IN ('matiz', 'spark', 'nexia', 'cobalt', 'gentra', 'nexia3');

-- Delivery and cargo, in the same list as the taxi classes (like Yandex Go's tabs: Taksi / Yetkazish / Yuk). A class has a category;
-- a delivery or cargo order carries the parcel, the person who receives it and a 4-digit code that he tells the courier at the door.
ALTER TABLE car_models ADD COLUMN category TEXT NOT NULL DEFAULT 'taxi' CHECK (category IN ('taxi', 'delivery', 'cargo'));

ALTER TABLE bookings ADD COLUMN recipient_name TEXT NOT NULL DEFAULT '';
ALTER TABLE bookings ADD COLUMN recipient_phone TEXT NOT NULL DEFAULT '';
ALTER TABLE bookings ADD COLUMN parcel_size TEXT NOT NULL DEFAULT '';
ALTER TABLE bookings ADD COLUMN parcel_note TEXT NOT NULL DEFAULT '';
ALTER TABLE bookings ADD COLUMN delivery_code TEXT NOT NULL DEFAULT '';

INSERT INTO car_models (id, name, seats, start_fee, per_km, per_min_wait, min_fare, sort, category) VALUES
  ('courier_moto', 'Moto (yetkazish)', 1, 3000, 1000, 200, 6000, 200, 'delivery'),
  ('courier_car', 'Mashina (yetkazish)', 3, 5000, 1700, 300, 10000, 210, 'delivery'),
  ('cargo_labo', 'Labo / Damas', 2, 20000, 3500, 500, 35000, 300, 'cargo'),
  ('cargo_gazel', 'Gazel', 2, 40000, 5000, 800, 60000, 310, 'cargo'),
  ('cargo_truck', 'Yuk mashinasi', 2, 80000, 8000, 1000, 120000, 320, 'cargo');

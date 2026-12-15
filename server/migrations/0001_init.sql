-- People. A passenger and a driver are both a user with a phone number (Taxi 1260 signs in with phone + SMS code).
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL UNIQUE,                 -- digits only, 998XXXXXXXXX
  name TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL DEFAULT 'uz' CHECK (lang IN ('uz', 'ru', 'qq')),   -- Uzbek, Russian, Karakalpak
  blocked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE otp_codes (
  phone TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER NOT NULL
);

-- What the passenger chooses (Cobalt, Gentra, Matiz...) and the tariff of that car: the fare is
-- start_fee + per_km * km + per_min_wait * waiting minutes, at least min_fare, rounded. All in so'm. The numbers are placeholders:
-- set the real ones in the admin panel.
CREATE TABLE car_models (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  seats INTEGER NOT NULL DEFAULT 4,
  image TEXT NOT NULL DEFAULT '',
  start_fee INTEGER NOT NULL,
  per_km INTEGER NOT NULL,
  per_min_wait INTEGER NOT NULL,
  min_fare INTEGER NOT NULL,
  commission_pct INTEGER NOT NULL DEFAULT 10 CHECK (commission_pct BETWEEN 0 AND 50),
  sort INTEGER NOT NULL DEFAULT 100,
  enabled INTEGER NOT NULL DEFAULT 1
);
INSERT INTO car_models (id, name, seats, start_fee, per_km, per_min_wait, min_fare, sort) VALUES
  ('matiz', 'Matiz', 4, 3500, 1300, 250, 7000, 10),
  ('spark', 'Spark', 4, 3500, 1300, 250, 7000, 20),
  ('nexia', 'Nexia', 4, 4000, 1500, 300, 8000, 30),
  ('cobalt', 'Cobalt', 4, 4000, 1500, 300, 8000, 40),
  ('gentra', 'Gentra', 4, 4500, 1700, 350, 9000, 50),
  ('nexia3', 'Nexia 3', 4, 4500, 1700, 350, 9000, 60);

-- A driver is a user an admin has registered; verified once the documents are checked.
CREATE TABLE drivers (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  car_model_id TEXT NOT NULL REFERENCES car_models(id),
  plate TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('offline', 'online', 'busy')),
  verified INTEGER NOT NULL DEFAULT 0,
  blocked INTEGER NOT NULL DEFAULT 0,
  lat REAL, lng REAL, heading REAL, located_at INTEGER,
  rating_sum INTEGER NOT NULL DEFAULT 0,
  rating_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX drivers_online ON drivers (lat, lng) WHERE status = 'online';

-- The reasons offered in the cancel dialog, in the three languages.
CREATE TABLE cancel_reasons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  side TEXT NOT NULL CHECK (side IN ('passenger', 'driver')),
  uz TEXT NOT NULL, ru TEXT NOT NULL, qq TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 100,
  enabled INTEGER NOT NULL DEFAULT 1
);
INSERT INTO cancel_reasons (side, uz, ru, qq, sort) VALUES
  ('passenger', 'Fikrimdan qaytdim', 'Передумал(а)', 'Pikirimnen qaytım', 10),
  ('passenger', 'Haydovchi uzoq kutdirdi', 'Водитель долго едет', 'Háydewshi uzaq kütirdi', 20),
  ('passenger', 'Boshqa taksi topdim', 'Нашёл(ла) другое такси', 'Basqa taksi taptım', 30),
  ('passenger', 'Manzilni xato kiritdim', 'Указал(а) неверный адрес', 'Mánzildi qátelik penen kiritim', 40),
  ('driver', 'Yo''lovchi javob bermadi', 'Пассажир не отвечает', 'Jolawshı juwap bermedi', 10),
  ('driver', 'Mashina buzildi', 'Поломка автомобиля', 'Mashina buzıldı', 20),
  ('driver', 'Manzil juda uzoq', 'Адрес слишком далеко', 'Mánzil júdá uzaq', 30);

-- A booking: from the request to the end of the trip. status: SEARCHING (offered to drivers one at a time), ACCEPTED (a driver is
-- coming), ARRIVED (waiting at the pickup), IN_PROGRESS (the taximeter runs), COMPLETED, CANCELLED.
CREATE TABLE bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  passenger_id INTEGER NOT NULL REFERENCES users(id),
  driver_id INTEGER REFERENCES users(id),
  car_model_id TEXT NOT NULL REFERENCES car_models(id),
  status TEXT NOT NULL DEFAULT 'SEARCHING' CHECK (status IN ('SEARCHING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  from_lat REAL NOT NULL, from_lng REAL NOT NULL, from_text TEXT NOT NULL DEFAULT '',
  to_lat REAL, to_lng REAL, to_text TEXT NOT NULL DEFAULT '',
  comment TEXT NOT NULL DEFAULT '',
  est_distance_m INTEGER, est_duration_s INTEGER, est_fare INTEGER,
  -- the taximeter, fed by the driver's phone while IN_PROGRESS
  meter_distance_m INTEGER NOT NULL DEFAULT 0,
  meter_wait_s INTEGER NOT NULL DEFAULT 0,
  meter_points INTEGER NOT NULL DEFAULT 0,
  last_lat REAL, last_lng REAL, last_at INTEGER,
  final_fare INTEGER, commission INTEGER,
  payment_method TEXT NOT NULL DEFAULT 'CASH',
  -- dispatch: who the trip is offered to now, and everyone it was offered to
  offered_to INTEGER REFERENCES users(id),
  offered_at INTEGER,
  offered_list TEXT NOT NULL DEFAULT '[]',
  cancel_reason_id INTEGER REFERENCES cancel_reasons(id),
  cancelled_by TEXT CHECK (cancelled_by IN ('passenger', 'driver', 'system')),
  rating INTEGER CHECK (rating BETWEEN 1 AND 5),
  client_key TEXT,
  created_at INTEGER NOT NULL,
  -- when the search for a driver began (again, if a driver cancelled): the search times out from here
  search_from INTEGER NOT NULL,
  accepted_at INTEGER, arrived_at INTEGER, started_at INTEGER, finished_at INTEGER
);
CREATE UNIQUE INDEX bookings_client_key ON bookings (passenger_id, client_key) WHERE client_key IS NOT NULL;
CREATE INDEX bookings_passenger ON bookings (passenger_id, id DESC);
CREATE INDEX bookings_driver ON bookings (driver_id, id DESC);
CREATE INDEX bookings_open ON bookings (status) WHERE status IN ('SEARCHING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS');

CREATE TABLE booking_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  at INTEGER NOT NULL,
  note TEXT
);
CREATE INDEX booking_events_booking ON booking_events (booking_id, id);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO settings (key, value) VALUES
  ('dispatch_radius_km', '5'),     -- drivers further from the pickup are not offered the trip
  ('offer_seconds', '20'),         -- how long a driver has to answer
  ('search_timeout_s', '150'),     -- no driver after this long: the booking is cancelled
  ('driver_fresh_s', '90'),        -- a driver whose phone has not reported for this long is not "there"
  ('round_to', '500');             -- fares are rounded to this many so'm

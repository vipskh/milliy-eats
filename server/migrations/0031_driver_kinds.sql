-- A driver can work in several kinds at once (a taxi, deliveries, cargo), each with its own class, plate and colour, each applied for in the
-- app and approved by the admin on its own. Offers go to a driver whose approved classes include the order's class. One subscription
-- covers them all. The drivers there are now moved over: their class becomes their one kind, approved when they were verified.
CREATE TABLE driver_classes (
  user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('taxi', 'delivery', 'cargo')),
  car_model_id TEXT NOT NULL,
  plate TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind)
);
CREATE INDEX driver_classes_model ON driver_classes (car_model_id, status);
INSERT INTO driver_classes (user_id, kind, car_model_id, plate, color, status, created_at, updated_at)
  SELECT d.user_id, COALESCE(NULLIF(m.category, ''), 'taxi'), d.car_model_id, d.plate, d.color, CASE WHEN d.verified = 1 THEN 'approved' ELSE 'pending' END, d.created_at, d.created_at
  FROM drivers d LEFT JOIN car_models m ON m.id = d.car_model_id;

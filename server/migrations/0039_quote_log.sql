-- Every price asked (POST /v1/quote), to find why a pin moved a little shows a higher price: the points, the road the phone sent (Yandex),
-- the road the server used (its source, km, minutes), the demand coefficient and each class's fare. Kept 3 days; setting quote_log 0
-- stops it.
CREATE TABLE quote_log (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  user_id INTEGER,
  from_lat REAL NOT NULL,
  from_lng REAL NOT NULL,
  to_lat REAL NOT NULL,
  to_lng REAL NOT NULL,
  via INTEGER NOT NULL DEFAULT 0,
  given_m INTEGER,
  given_s INTEGER,
  source TEXT,
  distance_m INTEGER,
  duration_s INTEGER,
  surge REAL,
  scheduled INTEGER NOT NULL DEFAULT 0,
  fares TEXT
);
CREATE INDEX quote_log_user ON quote_log (user_id, at);

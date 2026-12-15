-- Address search (geocoding): answers of the geocoder are kept, so the same question is asked of it only once; geo_log limits one user.
CREATE TABLE geo_cache (k TEXT PRIMARY KEY, v TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE geo_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE INDEX geo_log_user ON geo_log (user_id, at);

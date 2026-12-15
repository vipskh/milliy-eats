-- Milliy Pass: a monthly membership bought on Click's page. Only members collect laym (laym_pct of every finished order).
ALTER TABLE users ADD COLUMN pass_until INTEGER NOT NULL DEFAULT 0;
INSERT INTO settings (key, value) VALUES ('pass_price', '29000'), ('pass_days', '30') ON CONFLICT(key) DO NOTHING;

-- A driver's years of driving (asked in the application: Yandex Pro asks for 3+), and the documents checklist as agreed: the passport added,
-- the insurance (OSAGO) and the car inspection optional. Existing drivers' lists are rebuilt in the same shape, ticked as their account is.
ALTER TABLE drivers ADD COLUMN experience_years INTEGER;
UPDATE drivers SET documents = json_array(
  json_object('label', 'Pasport', 'ok', json(CASE WHEN verified = 1 THEN 'true' ELSE 'false' END), 'detail', CASE WHEN verified = 1 THEN 'Tasdiqlangan' ELSE 'Tekshiruvda' END, 'optional', json('false')),
  json_object('label', 'Haydovchilik guvohnomasi', 'ok', json(CASE WHEN verified = 1 THEN 'true' ELSE 'false' END), 'detail', CASE WHEN verified = 1 THEN 'Tasdiqlangan' ELSE 'Tekshiruvda' END, 'optional', json('false')),
  json_object('label', 'Texnik pasport', 'ok', json(CASE WHEN verified = 1 THEN 'true' ELSE 'false' END), 'detail', CASE WHEN verified = 1 THEN 'Tasdiqlangan' ELSE 'Tekshiruvda' END, 'optional', json('false')),
  json_object('label', 'Sug‘urta (OSAGO)', 'ok', json('false'), 'detail', 'Ixtiyoriy', 'optional', json('true')),
  json_object('label', 'Mashina ko‘rigi', 'ok', json('false'), 'detail', 'Ixtiyoriy', 'optional', json('true'))
);
INSERT OR IGNORE INTO settings (key, value) VALUES ('driver_min_experience', '3');

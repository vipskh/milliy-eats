-- The driver's application, as Yandex Pro asks it: the name as in the passport, the date the driving licence was given (the years of
-- driving come from it), the car (make, model, year, plate, colour) once for all the kinds he wants (a taxi, deliveries, cargo), and the
-- photos of his documents. The photos are kept in R2 (binding DOCS), never public: only the admin opens them. The admin checks each
-- photo, sets the class of each kind (the driver no longer picks it) and approves or sends the application back with a reason.
ALTER TABLE drivers ADD COLUMN full_name TEXT NOT NULL DEFAULT '';
ALTER TABLE drivers ADD COLUMN license_date TEXT NOT NULL DEFAULT '';
ALTER TABLE drivers ADD COLUMN car_make TEXT NOT NULL DEFAULT '';
ALTER TABLE drivers ADD COLUMN car_model TEXT NOT NULL DEFAULT '';
ALTER TABLE drivers ADD COLUMN car_year INTEGER;
ALTER TABLE drivers ADD COLUMN car_plate TEXT NOT NULL DEFAULT '';
ALTER TABLE drivers ADD COLUMN car_color TEXT NOT NULL DEFAULT '';
ALTER TABLE drivers ADD COLUMN want_kinds TEXT NOT NULL DEFAULT '';
-- draft: being filled in (or changed after an approval); sent: waiting for the admin; approved; rejected: sent back with app_note
ALTER TABLE drivers ADD COLUMN app_status TEXT NOT NULL DEFAULT 'draft';
ALTER TABLE drivers ADD COLUMN app_note TEXT NOT NULL DEFAULT '';
ALTER TABLE drivers ADD COLUMN app_sent_at INTEGER;
-- the drivers already working stay approved
UPDATE drivers SET app_status = 'approved' WHERE verified = 1;

CREATE TABLE driver_docs (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  part TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'ok', 'rejected')),
  note TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, part)
);

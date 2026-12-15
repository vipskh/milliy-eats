-- Every code sent, for the per-hour limit (an SMS costs money, so one phone cannot be made to receive an endless stream).
CREATE TABLE otp_log (id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX otp_log_phone ON otp_log (phone, at);
INSERT INTO settings (key, value) VALUES ('otp_gap_s', '60'), ('otp_per_hour', '5');

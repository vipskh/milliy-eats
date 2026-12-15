-- Our own SMS gateway (src/smsgw.js): an Android phone with our SIM ("Milliy SMS" app) holds a socket to the server, sends the texts
-- queued here and passes back the texts it receives (a hall owner answering "Y 1025" to confirm booking H1025).
CREATE TABLE sms_out (
  id INTEGER PRIMARY KEY,
  to_phone TEXT NOT NULL,
  text TEXT NOT NULL,
  -- queued: waiting for the phone; sending: handed to it, no answer yet; sent / failed: what the phone said (or the limit)
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed')),
  tries INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  created_at INTEGER NOT NULL,
  sent_at INTEGER
);
CREATE INDEX sms_out_status ON sms_out (status, id);
CREATE INDEX sms_out_created ON sms_out (created_at);

-- Texts the gateway phone received, and what the server did with each.
CREATE TABLE sms_in (
  id INTEGER PRIMARY KEY,
  from_phone TEXT NOT NULL,
  text TEXT NOT NULL,
  at INTEGER NOT NULL,
  result TEXT
);
CREATE INDEX sms_in_from ON sms_in (from_phone, at);

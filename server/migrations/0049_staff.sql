-- Milliy's staff: support operators (the Support website, /support) and admins, each with their own login, so every answer and every
-- look at a passenger's data is known by whom (staff_audit). Passwords are PBKDF2 hashes; a session is a random token kept as its SHA-256.
CREATE TABLE staff (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  login TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,                       -- shown to the passenger on an operator's answer
  role TEXT NOT NULL CHECK (role IN ('support', 'admin')),
  pass_hash TEXT NOT NULL,
  pass_salt TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  fails INTEGER NOT NULL DEFAULT 0,         -- wrong passwords in a row
  locked_until INTEGER NOT NULL DEFAULT 0,  -- after 5 of them, 15 minutes
  created_at INTEGER NOT NULL,
  last_login_at INTEGER
);
CREATE TABLE staff_sessions (
  token_hash TEXT PRIMARY KEY,
  staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX staff_sessions_staff ON staff_sessions (staff_id);
CREATE TABLE staff_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  action TEXT NOT NULL,                     -- login, view_user, view_ride, view_order, reply, close, search
  target TEXT NOT NULL DEFAULT '',          -- user:12, ride:345, order:67, chat:8
  at INTEGER NOT NULL
);
CREATE INDEX staff_audit_staff ON staff_audit (staff_id, id DESC);
CREATE INDEX staff_audit_target ON staff_audit (target, id DESC);
-- who answered (NULL: the old shared admin console)
ALTER TABLE support_messages ADD COLUMN staff_id INTEGER;

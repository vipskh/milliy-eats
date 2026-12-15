-- Signing in with Telegram (instead of an SMS code): the app asks for a one-time token and opens the bot with it (t.me/<bot>?start=<token>);
-- the person shares his own number there (Telegram proves it is his); the app asks with the token and gets its session. Ten minutes.
CREATE TABLE tg_logins (
  token TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('passenger', 'driver', 'owner')),
  register INTEGER NOT NULL DEFAULT 0,
  chat_id INTEGER,
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'done', 'used')),
  created_at INTEGER NOT NULL
);
CREATE INDEX tg_logins_chat ON tg_logins (chat_id, created_at);

-- Push notifications: each app on a phone tells the server its Firebase (FCM) token. One person may have the passenger, the driver
-- and the business app; a message goes to the tokens of the app it is for.
CREATE TABLE push_tokens (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  app TEXT NOT NULL CHECK (app IN ('taxi', 'driver', 'biznes')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX push_tokens_user ON push_tokens (user_id, app);

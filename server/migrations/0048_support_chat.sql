-- Milliy Assistant (Gemini, src/assistant.js) and its hand-off to a person: one chat per passenger conversation; the operator answers
-- in the same chat (the admin console), and the app shows it there.
CREATE TABLE support_chats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  -- ai: Gemini answers; waiting: handed to a person, nobody answered yet; operator: a person is answering; closed
  status TEXT NOT NULL DEFAULT 'ai' CHECK (status IN ('ai', 'waiting', 'operator', 'closed')),
  topic TEXT NOT NULL DEFAULT '',           -- why it was handed over (Gemini's words or the passenger's)
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX support_chats_user ON support_chats (user_id, id DESC);
CREATE INDEX support_chats_open ON support_chats (status, updated_at DESC);
CREATE TABLE support_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id INTEGER NOT NULL REFERENCES support_chats(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'ai', 'operator', 'system')),
  text TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',            -- the operator's name, shown on their bubble
  at INTEGER NOT NULL
);
CREATE INDEX support_messages_chat ON support_messages (chat_id, id);

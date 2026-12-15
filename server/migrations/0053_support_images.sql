-- A photo in a support chat (an operator sends one from the Support website): the R2 key in DOCS (support/<chat>/<time>-<rand>).
-- Shown to the chat's passenger (GET /v1/assistant/image/:id) and to the operators (GET /staff/api/images/:id); gone with the chat.
ALTER TABLE support_messages ADD COLUMN image TEXT;

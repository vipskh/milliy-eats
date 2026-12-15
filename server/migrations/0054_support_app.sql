-- Which app a support chat came from: Milliy Go (passengers), Milliy Driver (drivers, couriers, cargo) or Milliy Biznes (restaurants,
-- halls and studios). The AI gets that app's tools (src/aitools.js) and the operators see who is writing. One phone can be all three,
-- so each app keeps its own chat.
ALTER TABLE support_chats ADD COLUMN app TEXT NOT NULL DEFAULT 'go' CHECK (app IN ('go', 'driver', 'biznes'));

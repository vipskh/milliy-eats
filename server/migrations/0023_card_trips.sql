-- A trip "by card" is no longer paid from a so'm balance in the passenger's wallet (holding people's money is e-money): when it ends the
-- passenger pays what is due on Click's page. The wallet keeps laym only. A click payment is now for something: a wallet top-up (the hall
-- owners still top up), or a trip.
ALTER TABLE click_payments ADD COLUMN purpose TEXT NOT NULL DEFAULT 'topup';
ALTER TABLE click_payments ADD COLUMN booking_id INTEGER;
CREATE INDEX click_payments_booking ON click_payments (booking_id);

-- What a card trip still owes (0 once Click has it, or for a cash trip).
ALTER TABLE bookings ADD COLUMN due INTEGER NOT NULL DEFAULT 0;

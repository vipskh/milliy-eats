-- Studio: photographers, videographers and wedding services (a toastmaster, decoration, cakes, karnay-surnay, the cortege) list themselves
-- like the halls do: the same table, pictures, taken days, bookings the owner confirms and a monthly subscription (its own price). `kind`
-- stays 'hall' ("a place that is booked by the day"; its CHECK cannot be widened without rebuilding the table, which would cascade to the
-- pictures); `section` tells a hall from a studio.
ALTER TABLE vendors ADD COLUMN section TEXT NOT NULL DEFAULT 'hall';     -- 'hall' | 'studio'
ALTER TABLE vendors ADD COLUMN category TEXT NOT NULL DEFAULT '';        -- studio: 'photo' | 'wedding'
ALTER TABLE vendors ADD COLUMN subcat TEXT NOT NULL DEFAULT '';          -- studio: what it does (lib.js STUDIO_CATS)
ALTER TABLE vendors ADD COLUMN price_list TEXT NOT NULL DEFAULT '[]';    -- studio: [{name, price}], its services and their prices
CREATE INDEX vendors_section ON vendors (section, enabled, sub_until);
ALTER TABLE hall_bookings ADD COLUMN item TEXT NOT NULL DEFAULT '';      -- studio: the service asked for (from its price list)
INSERT INTO settings (key, value) VALUES ('studio_sub_price', '99000'), ('studio_trial_days', '14') ON CONFLICT(key) DO NOTHING;

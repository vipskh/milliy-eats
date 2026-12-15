-- Halls all over Uzbekistan: the region a hall is in (REGIONS in lib.js); `district` is then one of that region's districts or cities.
ALTER TABLE vendors ADD COLUMN region TEXT NOT NULL DEFAULT 'Toshkent shahri';

-- The road a trip took and how its price was found. track: the GPS fixes while moving ("lat,lng;lat,lng", five decimals), from the start;
-- start_lat/lng: where the trip started. fare_src: 'fixed' (the price of the order), 'yandex' (a trip without a destination priced at the
-- finish by Yandex's road, checked against the taximeter) or 'meter' (the taximeter's km and the minutes); final_*: what it was priced on.
ALTER TABLE bookings ADD COLUMN track TEXT;
ALTER TABLE bookings ADD COLUMN start_lat REAL;
ALTER TABLE bookings ADD COLUMN start_lng REAL;
ALTER TABLE bookings ADD COLUMN fare_src TEXT;
ALTER TABLE bookings ADD COLUMN final_distance_m INTEGER;
ALTER TABLE bookings ADD COLUMN final_duration_s INTEGER;

-- Demo restaurants for Eats (Tashkent, prices in so'm). Run on an EMPTY eats_restaurants table:
--   local:       wrangler d1 execute taxi-db --local --file scripts/seed-eats.sql
--   production:  only when the user says so.
-- The test (test/eats-e2e.mjs) loads this file, so its numbers are what the test expects.

INSERT INTO eats_restaurants (id, name, slug, image, phone, address, lat, lng, time_min, time_max, min_order, price_level, opens_min, closes_min, commission_pct, created_at, updated_at) VALUES
  (1, 'Forno Rosso', 'forno-rosso', 'https://images.unsplash.com/photo-1579751626657-72bc17010498?auto=format&fit=crop&w=800&q=80', '998712000001', 'Amir Temur ko‘chasi, 12', 41.3140, 69.2830, 20, 30, 30000, 2, 0, 1440, 10, strftime('%s','now'), strftime('%s','now')),
  (2, 'Smash Lab', 'smash-lab', 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=800&q=80', '998712000002', 'Mustaqillik maydoni yonida', 41.3085, 69.2760, 15, 25, 25000, 2, 0, 1440, 12, strftime('%s','now'), strftime('%s','now')),
  (3, 'Navat Oshxona', 'navat-oshxona', 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=800&q=80', '998712000003', 'Chilonzor, 9-kvartal', 41.3200, 69.2650, 25, 40, 40000, 2, 0, 1440, 10, strftime('%s','now'), strftime('%s','now')),
  (4, 'Sakura Sushi', 'sakura-sushi', 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&w=800&q=80', '998712000004', 'Yunusobod, 4-mavze', 41.3000, 69.2900, 30, 45, 60000, 3, 0, 1440, 15, strftime('%s','now'), strftime('%s','now')),
  (5, 'Daily Grind', 'daily-grind', 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=800&q=80', '998712000005', 'Shota Rustaveli, 22', 41.3095, 69.2810, 10, 15, 0, 1, 420, 1320, 12, strftime('%s','now'), strftime('%s','now')),
  (6, 'Fresh Market', 'fresh-market', 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=800&q=80', '998712000006', 'Bobur ko‘chasi, 5', 41.3150, 69.2700, 25, 40, 50000, 1, 0, 1440, 8, strftime('%s','now'), strftime('%s','now'));

INSERT INTO eats_restaurant_cuisines (restaurant_id, cuisine_id, sort) VALUES
  (1, (SELECT id FROM eats_cuisines WHERE code = 'pizza'), 10),
  (2, (SELECT id FROM eats_cuisines WHERE code = 'burgers'), 10),
  (3, (SELECT id FROM eats_cuisines WHERE code = 'uzbek'), 10),
  (3, (SELECT id FROM eats_cuisines WHERE code = 'kebab'), 20),
  (4, (SELECT id FROM eats_cuisines WHERE code = 'sushi'), 10),
  (5, (SELECT id FROM eats_cuisines WHERE code = 'coffee'), 10),
  (5, (SELECT id FROM eats_cuisines WHERE code = 'dessert'), 20),
  (6, (SELECT id FROM eats_cuisines WHERE code = 'grocery'), 10);

INSERT INTO eats_sections (id, restaurant_id, title, sort) VALUES
  (1, 1, 'Mashhur', 10), (2, 1, 'Pitsalar', 20), (3, 1, 'Ichimliklar', 30),
  (4, 2, 'Mashhur', 10), (5, 2, 'Yonma-yon', 20), (6, 2, 'Ichimliklar', 30),
  (7, 3, 'Milliy taomlar', 10), (8, 3, 'Kabob', 20), (9, 3, 'Ichimliklar', 30),
  (10, 4, 'Rollar', 10), (11, 4, 'Boshlang‘ichlar', 20),
  (12, 5, 'Kofe', 10), (13, 5, 'Shirinliklar', 20),
  (14, 6, 'Mevalar', 10), (15, 6, 'Sut mahsulotlari', 20);

INSERT INTO eats_items (id, restaurant_id, section_id, name, description, price, image, tag, sort) VALUES
  (1, 1, 1, 'Margherita', 'Pomidor sousi, mozzarella, rayhon va zaytun moyi.', 55000, 'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=600&q=80', 'Mashhur', 10),
  (2, 1, 1, 'Pepperoni', 'Pepperoni, mozzarella va achchiq asal.', 65000, 'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=600&q=80', 'Achchiq', 20),
  (3, 1, 2, 'Qo‘ziqorinli pitsa', 'Qo‘ziqorin, pishloq va truffel moyi.', 70000, 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=600&q=80', 'Yangi', 30),
  (4, 1, 3, 'Mineral suv', 'Gazli suv, 0,5 l.', 8000, '', '', 40),
  (5, 2, 4, 'Smash Double', 'Ikki qatlam go‘sht, cheddar, tuzlangan bodring va Lab sousi.', 52000, 'https://images.unsplash.com/photo-1586190848861-99aa4a171e90?auto=format&fit=crop&w=600&q=80', 'Mashhur', 10),
  (6, 2, 4, 'Klassik cheeseburger', 'Mol go‘shti, cheddar, salat, pomidor.', 45000, 'https://images.unsplash.com/photo-1571091718767-18b5b1457add?auto=format&fit=crop&w=600&q=80', '', 20),
  (7, 2, 5, 'Kartoshka fri', 'Parmezan bilan qovurilgan kartoshka.', 22000, 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=600&q=80', '', 30),
  (8, 2, 6, 'Vanil shake', 'Quyuq vanilli kokteyl.', 25000, '', '', 40),
  (9, 3, 7, 'Osh (palov)', 'Devzira guruch, mol go‘shti, sabzi, no‘xat.', 48000, 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=80', 'Mashhur', 10),
  (10, 3, 7, 'Lag‘mon', 'Qo‘lda cho‘zilgan lag‘mon, go‘sht va sabzavot.', 38000, 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=600&q=80', '', 20),
  (11, 3, 8, 'Shashlik (mol go‘shti)', 'Ko‘mirda pishirilgan, 1 sixga.', 18000, '', '', 30),
  (12, 3, 9, 'Ko‘k choy', 'Choynak, 0,8 l.', 9000, '', '', 40),
  (13, 4, 10, 'Filadelfiya roll', 'Losos, qaymoqli pishloq, bodring.', 78000, '', 'Mashhur', 10),
  (14, 4, 10, 'Kaliforniya roll', 'Krab, avokado, bodring.', 62000, '', '', 20),
  (15, 4, 11, 'Miso sho‘rva', 'Miso, tofu, vakame.', 25000, '', '', 30),
  (16, 5, 12, 'Latte', 'Ikki porsiya espresso va sut.', 24000, 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=600&q=80', 'Mashhur', 10),
  (17, 5, 12, 'Kapuchino', 'Espresso, sut va ko‘pik.', 22000, '', '', 20),
  (18, 5, 13, 'Qaymoqli kruassan', 'Yangi pishirilgan.', 18000, '', '', 30),
  (19, 6, 14, 'Banan, 1 kg', 'Yangi banan.', 22000, '', '', 10),
  (20, 6, 15, 'Sut 1 l', 'Pasterizatsiyalangan sut.', 12000, '', '', 10);

-- sizes (one is chosen) and extras (any number)
INSERT INTO eats_item_options (item_id, kind, title, price_delta, is_default, sort) VALUES
  (1, 'size', '25 sm', -10000, 0, 10), (1, 'size', '30 sm', 0, 1, 20), (1, 'size', '35 sm', 15000, 0, 30),
  (1, 'extra', 'Qo‘shimcha mozzarella', 8000, 0, 40), (1, 'extra', 'Sarimsoqli sous', 4000, 0, 50),
  (2, 'size', '25 sm', -10000, 0, 10), (2, 'size', '30 sm', 0, 1, 20), (2, 'size', '35 sm', 15000, 0, 30),
  (5, 'extra', 'Bekon', 10000, 0, 10), (5, 'extra', 'Qo‘shimcha go‘sht', 18000, 0, 20),
  (16, 'size', 'Kichik', 0, 1, 10), (16, 'size', 'O‘rta', 4000, 0, 20), (16, 'size', 'Katta', 8000, 0, 30),
  (16, 'extra', 'Yulaf suti', 5000, 0, 40), (16, 'extra', 'Vanil siropi', 3000, 0, 50);

-- deals: without a code they show on the card and apply by themselves; with a code the customer types it
INSERT INTO eats_offers (restaurant_id, code, title, kind, value, min_order) VALUES
  (1, NULL, 'Yetkazish bepul', 'free_delivery', 0, 100000),
  (2, NULL, '20% chegirma', 'percent', 20, 50000),
  (NULL, 'XURMO10', '10% chegirma', 'percent', 10, 40000),
  (NULL, 'SALOM', '10 000 so‘m chegirma', 'amount', 10000, 60000);

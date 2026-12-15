-- The taxi classes are Milliy Go, Komfort, Komfort+, Elektro, Business and Premier (the ids go, comfort, comfort_plus, green, black, premier).
-- The older classes are switched off; their drivers move to the nearest new class.
-- A booking may carry options (a pet, "I open the door myself", help finding the car ...) and may be for another person.
ALTER TABLE bookings ADD COLUMN options TEXT NOT NULL DEFAULT '[]';
ALTER TABLE bookings ADD COLUMN other_name TEXT NOT NULL DEFAULT '';
ALTER TABLE bookings ADD COLUMN other_phone TEXT NOT NULL DEFAULT '';

INSERT INTO car_models (id, name, seats, start_fee, per_km, per_min_wait, min_fare, sort, category) VALUES
  ('comfort_plus', 'Komfort+', 4, 5000, 1900, 380, 14500, 30, 'taxi'),
  ('premier', 'Premier', 3, 8000, 3200, 600, 23500, 60, 'taxi');
UPDATE car_models SET name = 'Milliy Go', seats = 4, start_fee = 4000, per_km = 1500, per_min_wait = 300, min_fare = 12500, sort = 10, enabled = 1, info = '{"desc":{"en":"The most affordable","uz":"Eng arzon tarif","ru":"Самый доступный"},"includes":{"en":["Everyday compact cars and sedans","Up to 4 riders","Cash or wallet"],"uz":["Har kungi ixcham mashina va sedanlar","4 yo‘lovchigacha","Naqd yoki hamyon"],"ru":["Компактные машины и седаны на каждый день","До 4 пассажиров","Наличные или кошелёк"]},"examples":["Daewoo Matiz","Chevrolet Spark","Daewoo Nexia"],"bags":2}' WHERE id = 'go';
UPDATE car_models SET name = 'Komfort', seats = 4, start_fee = 4500, per_km = 1700, per_min_wait = 350, min_fare = 13500, sort = 20, enabled = 1, info = '{"desc":{"en":"A calm ride with an experienced driver","uz":"Tajribali haydovchi bilan osoyishta safar","ru":"Спокойная поездка с опытным водителем"},"includes":{"en":["Drivers with high passenger ratings","Newer cars, tidy inside","Quiet ride on request"],"uz":["Yo‘lovchilar yuqori baholagan haydovchilar","Yangiroq va toza mashinalar","So‘rov bo‘yicha jim yurish"],"ru":["Водители с высоким рейтингом","Новые и чистые машины","Тихая поездка по запросу"]},"examples":["Chevrolet Cobalt","Ravon Nexia R3","Ravon Gentra"],"bags":3}' WHERE id = 'comfort';
UPDATE car_models SET name = 'Komfort+', seats = 4, start_fee = 5000, per_km = 1900, per_min_wait = 380, min_fare = 14500, sort = 30, enabled = 1, info = '{"desc":{"en":"Rest on a long trip","uz":"Uzoq safarda dam oling","ru":"Отдых в долгой поездке"},"includes":{"en":["Roomy cars with a comfortable back seat","Experienced drivers","Water on board"],"uz":["Orqa o‘rindig‘i qulay keng mashinalar","Tajribali haydovchilar","Mashinada suv"],"ru":["Просторные машины с удобным задним сиденьем","Опытные водители","Вода в машине"]},"examples":["Toyota Camry","Kia Optima","Hyundai Sonata"],"bags":3}' WHERE id = 'comfort_plus';
UPDATE car_models SET name = 'Elektro', seats = 4, start_fee = 5000, per_km = 1800, per_min_wait = 350, min_fare = 15500, sort = 40, enabled = 1, info = '{"desc":{"en":"A trip in a modern electric car","uz":"Zamonaviy elektromobilda safar","ru":"Поездка на современном электромобиле"},"includes":{"en":["Quiet and smooth ride","No tailpipe emissions","Phone charger"],"uz":["Jim va ravon yurish","Zararli gazsiz","Telefon uchun zaryadlagich"],"ru":["Тихая и плавная поездка","Без вредных выбросов","Зарядка для телефона"]},"examples":["BYD Song Plus","BYD Han","BYD Chazor"],"bags":2}' WHERE id = 'green';
UPDATE car_models SET name = 'Business', seats = 4, start_fee = 5500, per_km = 2000, per_min_wait = 400, min_fare = 15500, sort = 50, enabled = 1, info = '{"desc":{"en":"Premium for every day","uz":"Har kun uchun premium","ru":"Премиум на каждый день"},"includes":{"en":["Business-class sedans","Drivers who know the service standards","Phone charger and water"],"uz":["Biznes-klass sedanlari","Xizmat standartlarini biladigan haydovchilar","Telefon zaryadlagichi va suv"],"ru":["Седаны бизнес-класса","Водители, знающие стандарты сервиса","Зарядка и вода"]},"examples":["Chevrolet Malibu","Chevrolet Captiva"],"bags":3}' WHERE id = 'black';
UPDATE car_models SET name = 'Premier', seats = 3, start_fee = 8000, per_km = 3200, per_min_wait = 600, min_fare = 23500, sort = 60, enabled = 1, info = '{"desc":{"en":"Prestigious cars","uz":"Nufuzli avtomobillar","ru":"Престижные автомобили"},"includes":{"en":["Spacious executive sedans","A charger and a bottle of water for every rider","The best drivers of the service"],"uz":["Keng salonli rahbar sedanlari","Har bir yo‘lovchi uchun zaryadlagich va suv","Xizmatning eng yaxshi haydovchilari"],"ru":["Просторные представительские седаны","Зарядка и вода для каждого пассажира","Лучшие водители сервиса"]},"examples":["BYD Han","Hongqi E-QM5","Zeekr 001"],"bags":3}' WHERE id = 'premier';

UPDATE drivers SET car_model_id = CASE car_model_id
  WHEN 'saver' THEN 'go' WHEN 'moto' THEN 'go' WHEN 'bike' THEN 'go' WHEN 'xl' THEN 'comfort'
  WHEN 'blacksuv' THEN 'premier' WHEN 'exotic' THEN 'premier' ELSE car_model_id END;
UPDATE car_models SET enabled = 0 WHERE id IN ('saver', 'xl', 'blacksuv', 'exotic', 'moto', 'bike');

-- the tiles of the app: only classes that exist
DELETE FROM suggestions WHERE kind = 'class' AND class_id IN ('saver', 'xl', 'blacksuv', 'exotic', 'moto', 'bike');
UPDATE suggestions SET label_en = 'Komfort', label_uz = 'Komfort', label_ru = 'Комфорт', sub_en = 'A calm ride', sub_uz = 'Osoyishta safar', sub_ru = 'Спокойная поездка' WHERE id = 'comfort';
UPDATE suggestions SET label_en = 'Elektro', label_uz = 'Elektro', label_ru = 'Электро', sub_en = 'Electric cars', sub_uz = 'Elektromobillar', sub_ru = 'Электромобили', tag_en = 'Eco', tag_uz = 'Eko', tag_ru = 'Эко' WHERE id = 'green';
UPDATE suggestions SET label_en = 'Business', label_uz = 'Business', label_ru = 'Бизнес', sub_en = 'Premium for every day', sub_uz = 'Har kun uchun premium', sub_ru = 'Премиум на каждый день', icon = 'workspace_premium' WHERE id = 'black';
INSERT INTO suggestions (id, kind, class_id, icon, label_en, label_uz, label_ru, sub_en, sub_uz, sub_ru, sort) VALUES
  ('comfort_plus', 'class', 'comfort_plus', 'local_taxi', 'Komfort+', 'Komfort+', 'Комфорт+', 'Rest on a long trip', 'Uzoq safarda dam oling', 'Отдых в долгой поездке', 55),
  ('premier', 'class', 'premier', 'diamond', 'Premier', 'Premier', 'Премьер', 'Prestigious cars', 'Nufuzli avtomobillar', 'Престижные автомобили', 85);
UPDATE suggestions SET sort = 40 WHERE id = 'comfort';
UPDATE suggestions SET sort = 60 WHERE id = 'green';
UPDATE suggestions SET sort = 70 WHERE id = 'black';

-- Suggestions: the tiles of the passenger app (the home screen and the "Services" tab), edited in the admin panel, so a new one or a
-- changed tag needs no new app. kind: 'ride' | 'reserve' | 'courier' | 'class' (class_id is the car class it orders).
CREATE TABLE suggestions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  class_id TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '',
  label_en TEXT NOT NULL, label_uz TEXT NOT NULL DEFAULT '', label_ru TEXT NOT NULL DEFAULT '',
  sub_en TEXT NOT NULL DEFAULT '', sub_uz TEXT NOT NULL DEFAULT '', sub_ru TEXT NOT NULL DEFAULT '',
  tag_en TEXT NOT NULL DEFAULT '', tag_uz TEXT NOT NULL DEFAULT '', tag_ru TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 100,
  enabled INTEGER NOT NULL DEFAULT 1
);
INSERT INTO suggestions (id, kind, class_id, icon, label_en, label_uz, label_ru, sub_en, sub_uz, sub_ru, tag_en, tag_uz, tag_ru, sort) VALUES
  ('ride', 'ride', '', 'directions_car', 'Ride', 'Safar', 'Поездка', '', '', '', '', '', '', 10),
  ('reserve', 'reserve', '', 'event', 'Reserve', 'Oldindan', 'Заранее', '', '', '', 'Promo', 'Aksiya', 'Акция', 20),
  ('courier', 'courier', '', 'package_2', 'Courier', 'Kuryer', 'Курьер', 'Send a parcel', 'Posilka yuborish', 'Отправить посылку', '', '', '', 30),
  ('moto', 'class', 'moto', 'two_wheeler', 'Moto', 'Moto', 'Мото', 'Beat traffic', 'Tirbandlikdan qochish', 'Без пробок', 'Fast', 'Tez', 'Быстро', 40),
  ('comfort', 'class', 'comfort', 'local_taxi', 'Comfort', 'Komfort', 'Комфорт', 'Extra legroom', 'Keng o‘rindiq', 'Больше места', '', '', '', 50),
  ('xl', 'class', 'xl', 'airport_shuttle', 'XL', 'XL', 'XL', 'Up to 6 seats', '6 tagacha o‘rin', 'До 6 мест', '', '', '', 60),
  ('green', 'class', 'green', 'electric_car', 'Green', 'Yashil', 'Эко', 'Electric only', 'Faqat elektr', 'Только электро', 'Eco', 'Eko', 'Эко', 70),
  ('black', 'class', 'black', 'workspace_premium', 'Black', 'Black', 'Black', 'Premium cars', 'Premium mashinalar', 'Премиум', '', '', '', 80),
  ('exotic', 'class', 'exotic', 'speed', 'Exotic', 'Ekzotik', 'Экзотик', 'Supercar rides', 'Superkarlarda safar', 'Суперкары', 'New', 'Yangi', 'Новое', 90),
  ('bike', 'class', 'bike', 'pedal_bike', 'E-Bike', 'E-Velosiped', 'Э-велосипед', 'Ride yourself', 'O‘zingiz haydaysiz', 'Едете сами', '', '', '', 100),
  ('blacksuv', 'class', 'blacksuv', 'directions_car', 'Black SUV', 'Black SUV', 'Black SUV', 'Premium 6-seat', '6 o‘rinli premium', 'Премиум, 6 мест', '', '', '', 110);

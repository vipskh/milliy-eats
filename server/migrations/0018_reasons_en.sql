-- The cancel reasons in English too (the apps are Uzbek / Russian / English).
ALTER TABLE cancel_reasons ADD COLUMN en TEXT NOT NULL DEFAULT '';
UPDATE cancel_reasons SET en = 'I changed my mind' WHERE uz = 'Fikrimdan qaytdim';
UPDATE cancel_reasons SET en = 'The driver is taking too long' WHERE uz = 'Haydovchi uzoq kutdirdi';
UPDATE cancel_reasons SET en = 'I found another taxi' WHERE uz = 'Boshqa taksi topdim';
UPDATE cancel_reasons SET en = 'I entered the wrong address' WHERE uz = 'Manzilni xato kiritdim';
UPDATE cancel_reasons SET en = 'The passenger does not answer' WHERE uz = 'Yo''lovchi javob bermadi';
UPDATE cancel_reasons SET en = 'The car broke down' WHERE uz = 'Mashina buzildi';
UPDATE cancel_reasons SET en = 'The address is too far' WHERE uz = 'Manzil juda uzoq';

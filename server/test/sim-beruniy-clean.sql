UPDATE drivers SET status='offline', blocked=1 WHERE user_id IN (SELECT id FROM users WHERE phone LIKE '998912000%' AND name LIKE 'SIM%');

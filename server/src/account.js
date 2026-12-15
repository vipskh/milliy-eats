// Deleting a passenger's account: the personal data goes, the orders stay (the restaurants' and the couriers' books must still add up).
// The user row stays too, because orders point at it (ON DELETE RESTRICT): it loses its name and phone and is blocked, so no token works
// any more, and the phone number is free to sign up again as a new person.
import { fail, now } from './lib.js';

const OPEN_BOOKING = "('SEARCHING','ACCEPTED','ARRIVED','IN_PROGRESS')";
const OPEN_EATS = "('PLACED','ACCEPTED','READY','ASSIGNED','PICKED')";

export async function deleteAccount(env, user) {
  const db = env.DB;
  const [trip, eats] = await Promise.all([
    db.prepare(`SELECT 1 AS x FROM bookings WHERE passenger_id = ? AND status IN ${OPEN_BOOKING}`).bind(user.id).first(),
    db.prepare(`SELECT 1 AS x FROM eats_orders WHERE user_id = ? AND status IN ${OPEN_EATS}`).bind(user.id).first(),
  ]);
  if (trip || eats) fail(409, 'open_order', 'Avval faol buyurtmani tugating yoki bekor qiling');
  await db.batch([
    db.prepare('DELETE FROM eats_addresses WHERE user_id = ?').bind(user.id),
    db.prepare('DELETE FROM eats_favourites WHERE user_id = ?').bind(user.id),
    db.prepare('DELETE FROM push_tokens WHERE user_id = ?').bind(user.id),
    db.prepare('DELETE FROM user_data WHERE user_id = ?').bind(user.id),
    db.prepare('DELETE FROM inbox WHERE user_id = ?').bind(user.id),
    db.prepare('DELETE FROM pins WHERE user_id = ?').bind(user.id),
    db.prepare('DELETE FROM otp_codes WHERE phone = ?').bind(user.phone),
    db.prepare("UPDATE users SET name = '', phone = 'deleted-' || id, blocked = 1 WHERE id = ?").bind(user.id),
  ]);
  return { ok: true, deleted_at: now() };
}

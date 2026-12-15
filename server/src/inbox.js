// The inbox (messages for a person) and lost items.
import { fail, now } from './lib.js';
import { push } from './push.js';
import { live } from './live.js';
import { chatNote, openOperatorChat } from './assistant.js';

/** Puts a message in a person's inbox, and sends it to the passenger app as a push. */
export async function notify(db, userId, kind, title, body = '', bookingId = null) {
  const r = await db.prepare('INSERT INTO inbox (user_id, kind, title, body, booking_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(userId, kind, String(title).slice(0, 120), String(body).slice(0, 500), bookingId, now()).run();
  push(userId, 'taxi', title, body, { type: kind, booking_id: bookingId });
  return r;
}

export async function inboxList(env, user, limit = 50) {
  const { results } = await env.DB.prepare('SELECT id, kind, title, body, booking_id, created_at, read_at FROM inbox WHERE user_id = ? ORDER BY id DESC LIMIT ?').bind(user.id, Math.min(100, Math.max(1, limit))).all();
  const unread = await env.DB.prepare('SELECT COUNT(*) AS n FROM inbox WHERE user_id = ? AND read_at IS NULL').bind(user.id).first();
  return { items: results, unread: unread.n };
}

/** Marks messages read: the listed ids, or all of them. */
export async function inboxRead(env, user, ids) {
  if (Array.isArray(ids) && ids.length) {
    for (const id of ids.slice(0, 100)) await env.DB.prepare('UPDATE inbox SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL').bind(now(), Number(id), user.id).run();
  } else {
    await env.DB.prepare('UPDATE inbox SET read_at = ? WHERE user_id = ? AND read_at IS NULL').bind(now(), user.id).run();
  }
  return { ok: true };
}

const lostView = (r) => ({ id: r.id, booking_id: r.booking_id, number: 'T' + (1000 + r.booking_id), text: r.text, status: r.status, reply: r.reply, created_at: r.created_at, updated_at: r.updated_at });

/** A lost item can be reported for this many days after the trip ended (the app hides the button after it too). */
export const LOST_DAYS = 7;

/** "I left something in the car": about a trip the passenger took. */
export async function lostCreate(env, user, body) {
  const text = String(body.text ?? '').trim().slice(0, 500);
  if (text.length < 3) fail(400, 'empty', 'Nimani unutganingizni yozing');
  const b = await env.DB.prepare("SELECT id, driver_id, finished_at FROM bookings WHERE id = ? AND passenger_id = ? AND status = 'COMPLETED'").bind(Number(body.booking_id), user.id).first();
  if (!b) fail(404, 'not_found', 'Safar topilmadi');
  const t = now();
  // a trip of the last LOST_DAYS only (the driver is not asked about an old one), and one open request per trip (one push)
  if (!b.finished_at || t - b.finished_at > LOST_DAYS * 86400) fail(400, 'too_old', 'Bu safar ' + LOST_DAYS + ' kundan oldin bo‘lgan: yordam bo‘limi orqali yozing');
  // only the driver of the passenger's last finished ride is asked: he may still have it; an older ride goes through Support
  const last = await env.DB.prepare("SELECT id FROM bookings WHERE passenger_id = ? AND status = 'COMPLETED' ORDER BY id DESC LIMIT 1").bind(user.id).first();
  if (last?.id !== b.id) fail(409, 'not_last', 'Faqat oxirgi safaringiz haydovchisiga yozish mumkin. Oldingi safar bo‘yicha Yordam chatiga yozing');
  const open = await env.DB.prepare("SELECT id FROM lost_items WHERE booking_id = ? AND user_id = ? AND status = 'open'").bind(b.id, user.id).first();
  if (open) fail(409, 'already_open', 'Bu safar bo‘yicha murojaat allaqachon bor: javob suhbatga keladi');
  // a Support chat for it: the operators see it with the ride and the driver; the passenger talks to them there
  const chatId = await openOperatorChat(env.DB, user.id, 'Yo‘qolgan buyum: ' + text.slice(0, 80) + ' · T' + (1000 + b.id), text);
  const res = await env.DB.prepare('INSERT INTO lost_items (user_id, booking_id, text, chat_id, driver_notified_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(user.id, b.id, text, chatId, b.driver_id ? t : null, t, t).run();
  if (b.driver_id) askDriver(b.driver_id, res.meta.last_row_id, b.id, text);
  return { ...lostView({ id: res.meta.last_row_id, booking_id: b.id, text, status: 'open', reply: '', created_at: t, updated_at: t }), chat_id: chatId };
}

/** The driver hears at once: a push with "Topdim" / "Topmadim" (the driver app's category 'lost'), and a live note that shows the card. */
export function askDriver(driverId, lostId, bookingId, text) {
  push(driverId, 'driver', 'Yo‘lovchi buyum qoldirgan bo‘lishi mumkin', text.slice(0, 120) + ' · T' + (1000 + bookingId), { type: 'lost', lost_id: lostId }, 'lost');
  live([driverId], { t: 'lost', id: lostId });
}

/** How long a found item keeps the passenger's phone on the driver's card (to bring it back), from the driver's "found". */
export const LOST_RETURN_DAYS = 3;

/**
 * GET /v1/driver/lost: the lost items of the driver's rides still waiting for an answer (the last 14 days), and the ones he found and has
 * not given back yet — these with the passenger's name and phone, so he can call to return it (only then, only for LOST_RETURN_DAYS).
 */
export async function driverLostList(env, driver) {
  const t = now();
  const { results } = await env.DB.prepare(
    `SELECT l.id, l.booking_id, l.text, l.created_at, l.driver_answer, u.name AS passenger_name, u.phone AS passenger_phone
     FROM lost_items l JOIN bookings b ON b.id = l.booking_id JOIN users u ON u.id = l.user_id
     WHERE b.driver_id = ? AND l.status = 'open'
       AND ((l.driver_answer IS NULL AND l.created_at > ?) OR (l.driver_answer = 'found' AND l.driver_answered_at > ?))
     ORDER BY (l.driver_answer = 'found') DESC, l.id DESC LIMIT 20`).bind(driver.user_id, t - 14 * 86400, t - LOST_RETURN_DAYS * 86400).all();
  return {
    items: results.map((r) => {
      const found = r.driver_answer === 'found';
      return {
        id: r.id, booking_id: r.booking_id, text: r.text, created_at: r.created_at, number: 'T' + (1000 + r.booking_id), found,
        passenger: found ? { name: r.passenger_name || '', phone: r.passenger_phone } : null,
      };
    }),
  };
}

/**
 * POST /v1/driver/lost/:id {answer: 'found' | 'not_found' | 'returned', note?}: the answer goes into the passenger's Support chat (and a
 * push). "found" gives the driver the passenger's phone to bring it back; "returned" (only after "found") closes it.
 */
export async function driverLostAnswer(env, driver, id, body) {
  const db = env.DB;
  const answer = ['found', 'not_found', 'returned'].includes(body?.answer) ? body.answer : fail(400, 'bad_answer', 'Javob noto‘g‘ri');
  const note = String(body?.note ?? '').trim().slice(0, 300);
  const l = await db.prepare('SELECT l.* FROM lost_items l JOIN bookings b ON b.id = l.booking_id WHERE l.id = ? AND b.driver_id = ?').bind(Number(id), driver.user_id).first();
  if (!l) fail(404, 'not_found', 'So‘rov topilmadi');
  if (answer === 'returned') {
    if (l.driver_answer !== 'found' || l.status !== 'open') fail(409, 'not_found_yet', 'Avval «Topdim» deb belgilang');
    await db.prepare("UPDATE lost_items SET driver_answer = 'returned', status = 'closed', updated_at = ? WHERE id = ?").bind(now(), l.id).run();
    if (l.chat_id) await chatNote(db, l.chat_id, 'Haydovchi: buyumni qaytardi.');
    push(l.user_id, 'taxi', 'Buyumingiz qaytarildi', 'Haydovchi buyumni qaytarganini belgiladi', { type: 'support', chat_id: l.chat_id });
    return { ok: true };
  }
  await db.prepare('UPDATE lost_items SET driver_answer = ?, driver_note = ?, driver_answered_at = ?, updated_at = ? WHERE id = ?').bind(answer, note, now(), now(), l.id).run();
  const said = answer === 'found' ? 'Haydovchi: buyumni topdi. U qaytarish uchun sizga qo‘ng‘iroq qiladi.' : 'Haydovchi: mashinada topmadi.';
  if (l.chat_id) await chatNote(db, l.chat_id, said + (note ? ' «' + note + '»' : ''));
  push(l.user_id, 'taxi', answer === 'found' ? 'Buyumingiz topildi' : 'Haydovchi buyumni topmadi', said, { type: 'support', chat_id: l.chat_id });
  if (answer !== 'found') return { ok: true };
  // found: his phone shows the passenger's, to call and bring it back
  const u = await db.prepare('SELECT name, phone FROM users WHERE id = ?').bind(l.user_id).first();
  return { ok: true, passenger: { name: u?.name || '', phone: u?.phone } };
}

/** The operator asks the driver again (the Support website). */
export async function lostRemind(env, id) {
  const l = await env.DB.prepare('SELECT l.*, b.driver_id FROM lost_items l JOIN bookings b ON b.id = l.booking_id WHERE l.id = ?').bind(Number(id)).first();
  if (!l || !l.driver_id) fail(404, 'not_found', 'So‘rov topilmadi');
  await env.DB.prepare('UPDATE lost_items SET driver_notified_at = ? WHERE id = ?').bind(now(), l.id).run();
  askDriver(l.driver_id, l.id, l.booking_id, l.text);
  return { ok: true };
}

export async function lostList(env, user) {
  const { results } = await env.DB.prepare('SELECT * FROM lost_items WHERE user_id = ? ORDER BY id DESC LIMIT 50').bind(user.id).all();
  return results.map(lostView);
}

// Balances. A driver's balance: each trip adds what the platform owes him and takes the commission (a cash trip: -commission + promo
// discount made up; a wallet trip: also the fare the passenger paid from the wallet). Below `min_balance` he cannot work until he tops
// up at the office (the admin adds the payment). A trip by card is paid by the passenger on Click's page when it ends (bookings.due).

/** The passenger's card trip that is not paid yet (one at most: a new order waits for it). */
export const unpaidTrip = (db, userId) => db.prepare("SELECT id, due FROM bookings WHERE passenger_id = ? AND status = 'COMPLETED' AND due > 0 ORDER BY id DESC LIMIT 1").bind(userId).first();
import { fail, loadSettings, now } from './lib.js';
import { subOk } from './driversub.js';

/** One ledger row, and the balance next to it, together. */
export function addLedger(db, account, userId, amount, kind, bookingId = null, note = '') {
  const col = account === 'driver' ? ['drivers', 'balance', 'user_id'] : ['users', 'wallet', 'id'];
  return db.batch([
    db.prepare('INSERT INTO ledger (account, user_id, amount, kind, booking_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(account, userId, amount, kind, bookingId, String(note).slice(0, 200), now()),
    db.prepare(`UPDATE ${col[0]} SET ${col[1]} = ${col[1]} + ? WHERE ${col[2]} = ?`).bind(amount, userId),
  ]);
}

export async function ledgerList(db, account, userId, limit = 50) {
  const { results } = await db.prepare('SELECT id, amount, kind, booking_id, note, created_at FROM ledger WHERE account = ? AND user_id = ? ORDER BY id DESC LIMIT ?').bind(account, userId, Math.min(100, Math.max(1, limit))).all();
  return results;
}

export async function walletView(env, user) {
  const u = await env.DB.prepare('SELECT wallet, laym, pass_until FROM users WHERE id = ?').bind(user.id).first();
  return { balance: u?.wallet ?? 0, laym: u?.laym ?? 0, pass_until: u?.pass_until ?? 0, unpaid: (await unpaidTrip(env.DB, user.id)) ?? null, entries: await ledgerList(env.DB, 'passenger', user.id) };
}

export async function driverBalanceView(env, driver) {
  const d = await env.DB.prepare('SELECT balance FROM drivers WHERE user_id = ?').bind(driver.user_id).first();
  const s = await loadSettings(env.DB);
  return { balance: d?.balance ?? 0, min_balance: s.min_balance, can_work: (d?.balance ?? 0) >= s.min_balance, entries: await ledgerList(env.DB, 'driver', driver.user_id) };
}

/** Whether a driver may work (online and offered trips). */
export const canWork = (driver, s) => (driver.balance ?? 0) >= s.min_balance && subOk(driver, s);

/** A trip is over: the money moves. `toPay` is what the passenger pays (the fare less the promo discount). */
export async function settleTrip(db, b, fare, discount, commission) {
  const toPay = Math.max(0, fare - discount);
  const wallet = b.payment_method === 'WALLET';
  const driverNet = (wallet ? toPay : 0) + discount - commission;
  // a card trip: the passenger owes it until it is paid on Click's page; the driver has his share now (the platform waits for the money)
  if (wallet && toPay) await db.prepare('UPDATE bookings SET due = ? WHERE id = ?').bind(toPay, b.id).run();
  if (driverNet) await addLedger(db, 'driver', b.driver_id, driverNet, 'trip', b.id, wallet ? 'Karta bilan to‘langan safar' : 'Komissiya');
  return { toPay, wallet };
}

export async function adminAdjust(env, account, userId, amount, note) {
  const a = Math.round(Number(amount));
  if (!Number.isFinite(a) || a === 0 || Math.abs(a) > 100000000) fail(400, 'bad_amount', 'Summa noto‘g‘ri');
  await addLedger(env.DB, account, userId, a, a > 0 ? 'topup' : 'payout', null, note || (a > 0 ? 'To‘ldirish' : 'Yechib olish'));
  const col = account === 'driver' ? 'SELECT balance AS b FROM drivers WHERE user_id = ?' : 'SELECT wallet AS b FROM users WHERE id = ?';
  return (await env.DB.prepare(col).bind(userId).first())?.b ?? 0;
}

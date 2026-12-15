// Laym, the passenger's bonus (instead of promo codes in the app). Milliy Pass members get laym_pct of every finished order back as laym
// (cash or card); laym pays up to laym_max_pct of a later trip, cash ones too (the driver takes that much less cash). 1 laym = 1 so'm;
// what laym paid the platform makes up to the driver's balance (as with a promo discount).
import { fail, loadSettings, now } from './lib.js';
import { passOn } from './pass.js';

/** Whether laym can pay a part of a trip: any trip (cash too: the driver takes less cash and the platform makes the laym up to his balance). */
export const laymPays = () => true;

/** How much laym a trip of this fare (after the promo discount) can take from a balance. */
export const laymFor = (balance, payable, maxPct) => Math.max(0, Math.min(balance, Math.floor((payable * maxPct) / 100)));

export function laymAdd(db, userId, amount, kind, bookingId = null, note = '') {
  return db.batch([
    db.prepare('INSERT INTO laym_ledger (user_id, amount, kind, booking_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(userId, amount, kind, bookingId, String(note).slice(0, 200), now()),
    db.prepare('UPDATE users SET laym = laym + ? WHERE id = ?').bind(amount, userId),
  ]);
}

/**
 * A finished trip: laym is taken (when the passenger asked for it and paid by card), and a Milliy Pass member gets laym back on what
 * he paid. Returns {used, earned}. `payable` is the fare less the promo discount.
 */
export async function laymSettle(db, b, payable) {
  const s = await loadSettings(db);
  const u = await db.prepare('SELECT laym, pass_until FROM users WHERE id = ?').bind(b.passenger_id).first();
  let used = 0;
  if (b.use_laym && laymPays(b.payment_method)) {
    used = laymFor(u?.laym ?? 0, payable, s.laym_max_pct);
    if (used > 0) {
      // taken only if it is still there (two trips cannot spend the same laym)
      const r = await db.prepare('UPDATE users SET laym = laym - ? WHERE id = ? AND laym >= ?').bind(used, b.passenger_id, used).run();
      if (r.meta.changes === 1) await db.prepare('INSERT INTO laym_ledger (user_id, amount, kind, booking_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(b.passenger_id, -used, 'spend', b.id, 'Safar uchun', now()).run();
      else used = 0;
    }
  }
  const earned = passOn(u) ? Math.floor(((payable - used) * s.laym_pct) / 100) : 0;
  if (earned > 0) await laymAdd(db, b.passenger_id, earned, 'earn', b.id, 'Safardan qaytdi');
  await db.prepare('UPDATE bookings SET laym_used = ?, laym_earned = ? WHERE id = ?').bind(used, earned, b.id).run();
  return { used, earned };
}

/** What the passenger's views show of laym on a booking: asked for, used (final) or the estimate, and earned. */
export async function laymView(db, b, payable) {
  if (!b.use_laym && !b.laym_used && !b.laym_earned) return { use: false, used: 0, earned: 0 };
  if (b.final_fare != null) return { use: !!b.use_laym, used: b.laym_used, earned: b.laym_earned };
  const [u, s] = await Promise.all([db.prepare('SELECT laym FROM users WHERE id = ?').bind(b.passenger_id).first(), loadSettings(db)]);
  return { use: true, used: laymFor(u?.laym ?? 0, payable, s.laym_max_pct), earned: 0 };
}

/** The passenger's laym: balance, the rules and the last changes. */
export async function laymList(env, user) {
  const [u, s, rows] = await Promise.all([
    env.DB.prepare('SELECT laym FROM users WHERE id = ?').bind(user.id).first(),
    loadSettings(env.DB),
    env.DB.prepare('SELECT id, amount, kind, booking_id, note, created_at FROM laym_ledger WHERE user_id = ? ORDER BY id DESC LIMIT 50').bind(user.id).all(),
  ]);
  return { balance: u?.laym ?? 0, pct: s.laym_pct, max_pct: s.laym_max_pct, entries: rows.results };
}

/** The admin gives (or takes) laym by phone. */
export async function laymAdmin(db, userId, amount, note) {
  const a = Math.round(Number(amount));
  if (!Number.isFinite(a) || a === 0 || Math.abs(a) > 100000000) fail(400, 'bad_amount', 'Summa noto‘g‘ri');
  await laymAdd(db, userId, a, 'admin', null, note || 'Administrator');
  return (await db.prepare('SELECT laym FROM users WHERE id = ?').bind(userId).first())?.laym ?? 0;
}

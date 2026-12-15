// Milliy Biznes's subscription: one a month for the owner (users.biz_sub_until), however many halls and studios he lists. While it runs his
// places are listed and can be booked; when it runs out they are hidden from the passengers (his app still has them) until it is paid.
// It is paid on Click's page (click.js, purpose 'bsub') or taken from his wallet when it runs out (renewBiz). The free days come once,
// with his first place. A place with no owner (put in by the admin) keeps its own vendors.sub_until.
import { loadSettings, now } from './lib.js';

export const BIZ_DAYS = 30;

/** SQL: until when a row of `vendors` is listed (its owner's subscription; a place with no owner, its own). */
export const LISTED_UNTIL = '(CASE WHEN vendors.owner_id IS NULL THEN vendors.sub_until ELSE (SELECT u.biz_sub_until FROM users u WHERE u.id = vendors.owner_id) END)';

export async function bizUntil(db, userId) {
  return (await db.prepare('SELECT biz_sub_until FROM users WHERE id = ?').bind(userId).first())?.biz_sub_until ?? 0;
}

/** Days on top: from now, or from its end while it runs. Returns the new end. */
export async function bizExtend(db, userId, days) {
  await db.prepare('UPDATE users SET biz_sub_until = MAX(biz_sub_until, ?) + ? WHERE id = ?').bind(now(), Math.round(days * 86400), userId).run();
  return bizUntil(db, userId);
}

/** The admin sets the end (a gift of days, or 1 to end it). */
export async function bizSet(db, userId, until) {
  await db.prepare('UPDATE users SET biz_sub_until = ? WHERE id = ?').bind(Math.max(0, Math.round(until)), userId).run();
  return bizUntil(db, userId);
}

/** His first place: the free days start now, once. */
export async function bizTrial(db, userId) {
  const s = await loadSettings(db);
  await db.prepare('UPDATE users SET biz_sub_until = MAX(biz_sub_until, ?), biz_trial_used = 1 WHERE id = ? AND biz_trial_used = 0').bind(now() + s.biz_trial_days * 86400, userId).run();
}

/** What the app shows: running or not, until when, the seconds left (the app counts down on its own clock), the price of a month. */
export async function bizView(db, userId, s = null) {
  s = s ?? (await loadSettings(db));
  const until = await bizUntil(db, userId);
  const t = now();
  return { active: until > t, until, seconds_left: Math.max(0, until - t), price: s.biz_sub_price, days: BIZ_DAYS, trial_days: s.biz_trial_days };
}

/**
 * Owners whose subscription ran out are renewed for a month from their wallet, when there is enough in it and they list anything (done
 * whenever somebody looks, and after a top-up). The owner is claimed first, so that two requests never pay twice.
 */
export async function renewBiz(db, ownerId = null) {
  const t = now();
  const { results } = await db
    .prepare(`SELECT id, biz_sub_until FROM users WHERE biz_sub_until <= ? AND EXISTS (SELECT 1 FROM vendors v WHERE v.owner_id = users.id AND v.enabled = 1)${ownerId ? ' AND id = ?' : ''}`)
    .bind(...(ownerId ? [t, ownerId] : [t]))
    .all();
  if (!results.length) return;
  const s = await loadSettings(db);
  for (const u of results) {
    const until = t + BIZ_DAYS * 86400;
    const claim = await db.prepare('UPDATE users SET biz_sub_until = ? WHERE id = ? AND biz_sub_until = ?').bind(until, u.id, u.biz_sub_until).run();
    if (claim.meta.changes !== 1) continue;
    if (s.biz_sub_price > 0) {
      const paid = await db.prepare('UPDATE users SET wallet = wallet - ? WHERE id = ? AND wallet >= ?').bind(s.biz_sub_price, u.id, s.biz_sub_price).run();
      if (paid.meta.changes !== 1) {
        await db.prepare('UPDATE users SET biz_sub_until = ? WHERE id = ? AND biz_sub_until = ?').bind(u.biz_sub_until, u.id, until).run();
        continue;
      }
      await db.prepare('INSERT INTO ledger (account, user_id, amount, kind, booking_id, note, created_at) VALUES (?, ?, ?, ?, NULL, ?, ?)').bind('passenger', u.id, -s.biz_sub_price, 'sub', 'Milliy Biznes obunasi', t).run();
    }
  }
}

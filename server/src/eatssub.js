// The restaurant owner's subscription (instead of a commission): a week or a month, one for all his restaurants, as the driver's
// (driversub.js). It runs until users.eats_sub_until, in server time; the app is told the seconds left and counts down on its own
// clock. Paid on Click's page (click.js, purpose 'esub_<plan>'). With the setting eats_subs on, a restaurant whose owner's
// subscription ran out is not shown and takes no orders (one put in by the admin, with no owner, always is).
import { fail, loadSettings, now } from './lib.js';

export const EATS_PLANS = ['week', 'month'];
const DAYS = { week: 7, month: 30 };

export const eatsPlanPrice = (s, plan) => (plan === 'week' ? s.eats_sub_week : s.eats_sub_month);
export const eatsPlanDays = (plan) => DAYS[plan];
export const validEatsPlan = (plan) => (EATS_PLANS.includes(plan) ? plan : fail(400, 'bad_plan', 'Tarif noto‘g‘ri'));

/** SQL (for a row `r` of eats_restaurants, bind `now` once): shown while its owner's subscription runs, or with no owner. */
export const SUB_OK_SQL = '(r.owner_id IS NULL OR (SELECT u.eats_sub_until FROM users u WHERE u.id = r.owner_id) > ?)';

/** Whether this restaurant's owner may sell now (subscriptions on: only with a running one). */
export async function eatsSubOk(db, r, s, t = now()) {
  if (!s.eats_subs || !r.owner_id) return true;
  const u = await db.prepare('SELECT eats_sub_until FROM users WHERE id = ?').bind(r.owner_id).first();
  return (u?.eats_sub_until ?? 0) > t;
}

/** Adds days: from now, or from its end while it runs. Returns the new end. */
export async function eatsSubExtend(db, userId, days) {
  await db.prepare('UPDATE users SET eats_sub_until = MAX(eats_sub_until, ?) + ? WHERE id = ?').bind(now(), Math.round(days * 86400), userId).run();
  return (await db.prepare('SELECT eats_sub_until FROM users WHERE id = ?').bind(userId).first())?.eats_sub_until ?? 0;
}

/** His first restaurant approved: the free days start now, once. */
export async function eatsTrial(db, userId) {
  const s = await loadSettings(db);
  await db.prepare('UPDATE users SET eats_sub_until = MAX(eats_sub_until, ?), eats_trial_used = 1 WHERE id = ? AND eats_trial_used = 0')
    .bind(now() + s.eats_trial_days * 86400, userId).run();
}

/** What Milliy Biznes shows: on or not, running or not, until when, the seconds left, the plans with their prices. */
export async function eatsSubView(db, userId) {
  const s = await loadSettings(db);
  const u = await db.prepare('SELECT eats_sub_until, eats_trial_used FROM users WHERE id = ?').bind(userId).first();
  const t = now();
  const until = u?.eats_sub_until ?? 0;
  return {
    on: !!s.eats_subs,
    active: until > t,
    until,
    seconds_left: Math.max(0, until - t),
    trial_days: u?.eats_trial_used ? 0 : s.eats_trial_days,
    plans: EATS_PLANS.map((id) => ({ id, price: eatsPlanPrice(s, id), days: DAYS[id] })),
  };
}

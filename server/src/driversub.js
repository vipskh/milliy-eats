// The driver's subscription (instead of a commission): a day, a week or a month. It runs until drivers.sub_until, in server time; the app
// is told how many seconds are left and counts down on its own clock, so changing the phone's time changes nothing. Paid on Click's page
// only (click.js, purpose 'dsub_<plan>'): Lime and promo are the passengers', not a way to pay for it.

import { fail, loadSettings, now } from './lib.js';

export const PLANS = ['day', 'week', 'month'];
const DAYS = { day: 1, week: 7, month: 30 };

/** The price of a plan in so'm (from the settings). */
export const planPrice = (s, plan) => (plan === 'day' ? s.driver_sub_day : plan === 'week' ? s.driver_sub_week : s.driver_sub_month);
export const planDays = (plan) => DAYS[plan];
export const validPlan = (plan) => (PLANS.includes(plan) ? plan : fail(400, 'bad_plan', 'Tarif noto‘g‘ri'));

/** Whether this driver may work now (subscriptions on: only with a running one). */
export const subOk = (driver, s, t = now()) => !s.driver_subs || (driver.sub_until ?? 0) > t;

/** Adds days to the subscription: from now, or from its end while it runs. Returns the new end. */
export async function subExtend(db, userId, days) {
  await db.prepare('UPDATE drivers SET sub_until = MAX(sub_until, ?) + ? WHERE user_id = ?').bind(now(), Math.round(days * 86400), userId).run();
  return (await db.prepare('SELECT sub_until FROM drivers WHERE user_id = ?').bind(userId).first())?.sub_until ?? 0;
}

/** A driver just verified: the free days start now (once: a driver who already had any subscription gets none). */
export async function subTrial(db, userId) {
  const s = await loadSettings(db);
  if (s.driver_trial_days > 0) await db.prepare('UPDATE drivers SET sub_until = ? WHERE user_id = ? AND sub_until = 0').bind(now() + s.driver_trial_days * 86400, userId).run();
}

export async function subView(env, driver) {
  const s = await loadSettings(env.DB);
  const d = await env.DB.prepare('SELECT sub_until FROM drivers WHERE user_id = ?').bind(driver.user_id).first();
  const t = now();
  const until = d?.sub_until ?? 0;
  return {
    on: !!s.driver_subs,
    active: until > t,
    until,
    // what the app counts down from (its own clock never decides)
    seconds_left: Math.max(0, until - t),
    plans: PLANS.map((id) => ({ id, price: planPrice(s, id), days: DAYS[id] })),
  };
}

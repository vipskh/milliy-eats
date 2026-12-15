// Milliy Pass: a monthly membership (pass_price so'm for pass_days days), bought on Click's page; paying again adds the days on top.
// Members collect laym on every finished order (laym.js). The admin can also give days by phone.
import { loadSettings, now } from './lib.js';

/** Whether this user (a row with pass_until) is a member now. */
export const passOn = (u) => (u?.pass_until ?? 0) > now();

/** Adds days to the membership (from now, or from its end while it runs). Returns the new end. */
export async function passExtend(db, userId, days) {
  await db.prepare('UPDATE users SET pass_until = MAX(pass_until, ?) + ? WHERE id = ?').bind(now(), Math.round(days * 86400), userId).run();
  return (await db.prepare('SELECT pass_until FROM users WHERE id = ?').bind(userId).first())?.pass_until ?? 0;
}

export async function passView(env, user) {
  const [u, s] = await Promise.all([env.DB.prepare('SELECT pass_until FROM users WHERE id = ?').bind(user.id).first(), loadSettings(env.DB)]);
  return {
    active: passOn(u), until: u?.pass_until ?? 0, price: s.pass_price, days: s.pass_days, laym_pct: s.laym_pct, laym_max_pct: s.laym_max_pct,
    wait_min: Math.round(s.pass_wait_s / 60), wait_now_min: Math.round(s.pass_wait_now_s / 60), free_wait_min: Math.round(s.free_wait_s / 60),
    plans: [{ id: 'month', price: s.pass_price, days: s.pass_days }, { id: 'year', price: s.pass_year_price, days: s.pass_year_days }],
  };
}

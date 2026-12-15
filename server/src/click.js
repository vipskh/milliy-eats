// Paying through Click (SHOP API): a finished trip by card, or a top-up of a wallet (the hall owners'). The app asks for a top-up and opens the Click page we hand back; Click then calls
// /click/prepare and /click/complete on this server (form fields, signed with md5 and our secret key), and on success the money is added
// to the person's wallet (users.wallet, a ledger row). Settings: CLICK_SERVICE_ID, CLICK_MERCHANT_ID (vars), CLICK_SECRET_KEY (secret).
// Without them a development server (DEV=1) hands back its own page /click/dev/<id> that pays at the press of a button.
import { BIZ_DAYS, bizExtend } from './bizsub.js';
import { addLedger } from './money.js';
import { fail, loadSettings, now } from './lib.js';
import { renewDue } from './vendors.js';
import { passExtend } from './pass.js';
import { planDays, planPrice, subExtend, validPlan } from './driversub.js';
import { restChanged } from './eats-live.js';
import { eatsPlanDays, eatsPlanPrice, eatsSubExtend, validEatsPlan } from './eatssub.js';

const MIN = 1000, MAX = 10000000;
const enc = new TextEncoder();
const md5 = async (s) => [...new Uint8Array(await crypto.subtle.digest('MD5', enc.encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

export const clickConfigured = (env) => !!(env.CLICK_SERVICE_ID && env.CLICK_MERCHANT_ID && env.CLICK_SECRET_KEY);

/** Where a payment is paid: Click's page, or on a development server without Click our own stand-in. */
function payUrl(env, id, a, origin) {
  const dev = env.DEV === '1' && !clickConfigured(env);
  if (!dev && !clickConfigured(env)) fail(503, 'click_off', 'Click sozlanmagan');
  return dev
    ? `${origin}/click/dev/${id}`
    : `https://my.click.uz/services/pay?service_id=${encodeURIComponent(env.CLICK_SERVICE_ID)}&merchant_id=${encodeURIComponent(env.CLICK_MERCHANT_ID)}&amount=${a}&transaction_param=mt${id}`;
}

/** A new top-up of `amount` so'm: the address of the page where it is paid. */
export async function createTopup(env, user, amount, origin) {
  const a = Math.round(Number(amount));
  if (!(a >= MIN && a <= MAX)) fail(400, 'bad_amount', `Summa ${MIN} dan ${MAX} so‘mgacha bo‘lsin`);
  payUrl(env, 0, a, origin);
  const t = now();
  const r = await env.DB.prepare('INSERT INTO click_payments (user_id, amount, created_at, updated_at) VALUES (?, ?, ?, ?)').bind(user.id, a, t, t).run();
  const id = r.meta.last_row_id;
  return { id, amount: a, url: payUrl(env, id, a, origin) };
}

/** Paying a finished trip by card: what it still owes, on Click's page (the same payment again while it is not paid). */
export async function createTripPayment(env, user, bookingId, origin) {
  const db = env.DB;
  const b = await db.prepare('SELECT id, passenger_id, due FROM bookings WHERE id = ?').bind(bookingId).first();
  if (!b || b.passenger_id !== user.id) fail(404, 'not_found', 'Buyurtma topilmadi');
  if (!(b.due > 0)) fail(409, 'paid', 'Bu safar to‘langan');
  let p = await db.prepare("SELECT id FROM click_payments WHERE booking_id = ? AND purpose = 'trip' AND status IN ('new', 'prepared') AND amount = ? ORDER BY id DESC LIMIT 1").bind(b.id, b.due).first();
  if (!p) {
    payUrl(env, 0, b.due, origin);
    const t = now();
    const r = await db.prepare("INSERT INTO click_payments (user_id, amount, purpose, booking_id, created_at, updated_at) VALUES (?, ?, 'trip', ?, ?, ?)").bind(user.id, b.due, b.id, t, t).run();
    p = { id: r.meta.last_row_id };
  }
  return { id: p.id, amount: b.due, url: payUrl(env, p.id, b.due, origin) };
}

/** Whether a top-up went through (the app asks after the Click page is closed). */
export async function topupStatus(env, user, id) {
  const p = await env.DB.prepare('SELECT id, amount, status FROM click_payments WHERE id = ? AND user_id = ?').bind(id, user.id).first();
  if (!p) fail(404, 'not_found', 'To‘lov topilmadi');
  return p;
}

/** Buying Milliy Pass on Click's page: a month (pass_price for pass_days) or a year (pass_year_price for pass_year_days). */
export async function createPassPayment(env, user, origin, plan) {
  const s = await loadSettings(env.DB);
  const year = plan === 'year';
  const amount = year ? s.pass_year_price : s.pass_price;
  payUrl(env, 0, amount, origin);
  const t = now();
  const r = await env.DB.prepare('INSERT INTO click_payments (user_id, amount, purpose, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').bind(user.id, amount, year ? 'pass_year' : 'pass', t, t).run();
  const id = r.meta.last_row_id;
  return { id, amount, url: payUrl(env, id, amount, origin) };
}

/** A driver's subscription (a day, a week or a month) on Click's page. */
export async function createDriverSubPayment(env, driver, origin, plan) {
  const s = await loadSettings(env.DB);
  const amount = planPrice(s, validPlan(plan));
  payUrl(env, 0, amount, origin);
  const t = now();
  const r = await env.DB.prepare('INSERT INTO click_payments (user_id, amount, purpose, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').bind(driver.user_id, amount, 'dsub_' + plan, t, t).run();
  const id = r.meta.last_row_id;
  return { id, amount, url: payUrl(env, id, amount, origin) };
}

/** Milliy Biznes's month, on Click's page (as the driver's subscription): one for all the owner's places (bizsub.js). */
export async function createBizSubPayment(env, user, origin) {
  const db = env.DB;
  const s = await loadSettings(db);
  const amount = s.biz_sub_price;
  payUrl(env, 0, amount, origin);
  const t = now();
  const r = await db.prepare('INSERT INTO click_payments (user_id, amount, purpose, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').bind(user.id, amount, 'bsub', t, t).run();
  const id = r.meta.last_row_id;
  return { id, amount, url: payUrl(env, id, amount, origin) };
}

/** A restaurant owner's subscription (a week or a month) on Click's page (eatssub.js). */
export async function createEatsSubPayment(env, user, origin, plan) {
  const s = await loadSettings(env.DB);
  const amount = eatsPlanPrice(s, validEatsPlan(plan));
  payUrl(env, 0, amount, origin);
  const t = now();
  const r = await env.DB.prepare('INSERT INTO click_payments (user_id, amount, purpose, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').bind(user.id, amount, 'esub_' + plan, t, t).run();
  const id = r.meta.last_row_id;
  return { id, amount, url: payUrl(env, id, amount, origin) };
}

/** The money arrived, once: a trip is paid; a top-up goes into the wallet, then any hall subscription that waited for it is renewed. */
async function credit(env, p, clickId) {
  const r = await env.DB.prepare("UPDATE click_payments SET status = 'paid', click_trans_id = COALESCE(?, click_trans_id), updated_at = ? WHERE id = ? AND status != 'paid'").bind(clickId, now(), p.id).run();
  if (r.meta.changes !== 1) return;
  // Milliy Biznes's month (and a place's month asked for before it became one for the owner): 30 days on top, all his places listed again
  if (p.purpose === 'bsub' || p.purpose.startsWith('vsub_')) {
    await bizExtend(env.DB, p.user_id, BIZ_DAYS);
    return;
  }
  if (p.purpose.startsWith('dsub_')) {
    await subExtend(env.DB, p.user_id, planDays(p.purpose.slice(5)) ?? 0);
    return;
  }
  // a restaurant owner's week or month: his restaurants are shown again at once (the customers' screens hear it)
  if (p.purpose.startsWith('esub_')) {
    await eatsSubExtend(env.DB, p.user_id, eatsPlanDays(p.purpose.slice(5)) ?? 0);
    const { results } = await env.DB.prepare('SELECT id FROM eats_restaurants WHERE owner_id = ?').bind(p.user_id).all();
    for (const r of results) restChanged(env, r.id);
    return;
  }
  if (p.purpose === 'pass' || p.purpose === 'pass_year') {
    const s = await loadSettings(env.DB);
    await passExtend(env.DB, p.user_id, p.purpose === 'pass_year' ? s.pass_year_days : s.pass_days);
    return;
  }
  if (p.purpose === 'trip') {
    await env.DB.prepare('UPDATE bookings SET due = MAX(0, due - ?) WHERE id = ?').bind(p.amount, p.booking_id).run();
    return;
  }
  await addLedger(env.DB, 'passenger', p.user_id, p.amount, 'topup', null, 'Click');
  await renewDue(env.DB, p.user_id);
}

const answer = (o) => new Response(JSON.stringify(o), { headers: { 'Content-Type': 'application/json' } });

/** Click's two calls. `action` 0 = prepare, 1 = complete. Errors are Click's codes (-1 sign, -2 amount, -4 paid, -5/-6 not found, -9 cancelled). */
export async function clickCallback(env, req, step) {
  const ct = req.headers.get('Content-Type') || '';
  let f = {};
  if (ct.includes('application/json')) f = await req.json().catch(() => ({}));
  else f = Object.fromEntries((await req.formData().catch(() => new FormData())).entries());
  const g = (k) => String(f[k] ?? '');
  const base = { click_trans_id: g('click_trans_id'), merchant_trans_id: g('merchant_trans_id') };
  const bad = (error, error_note) => answer({ ...base, error, error_note });
  if (!env.CLICK_SECRET_KEY) return bad(-8, 'Not configured');
  const action = step === 'prepare' ? '0' : '1';
  const signed = g('click_trans_id') + g('service_id') + env.CLICK_SECRET_KEY + g('merchant_trans_id') + (step === 'complete' ? g('merchant_prepare_id') : '') + g('amount') + g('action') + g('sign_time');
  if (g('sign_string') !== (await md5(signed))) return bad(-1, 'SIGN CHECK FAILED!');
  if (g('action') !== action) return bad(-3, 'Action not found');
  if (env.CLICK_SERVICE_ID && g('service_id') !== String(env.CLICK_SERVICE_ID)) return bad(-8, 'Error in request from click');
  // our payments are "mt<id>" (the Click service is shared with Xurmo, whose function hands these to us); a bare number reads too
  const id = Number(g('merchant_trans_id').replace(/^mt/, ''));
  const p = Number.isInteger(id) ? await env.DB.prepare('SELECT * FROM click_payments WHERE id = ?').bind(id).first() : null;
  if (!p) return bad(step === 'prepare' ? -5 : -6, step === 'prepare' ? 'User does not exist' : 'Transaction does not exist');
  if (step === 'complete' && Number(g('merchant_prepare_id').replace(/^mt/, '')) !== p.id) return bad(-6, 'Transaction does not exist');
  if (p.status === 'paid') return bad(-4, 'Already paid');
  if (p.status === 'cancelled') return bad(-9, 'Transaction cancelled');
  if (Math.abs(Number(g('amount')) - p.amount) > 0.01) return bad(-2, 'Incorrect parameter amount');
  if (step === 'prepare') {
    await env.DB.prepare("UPDATE click_payments SET status = 'prepared', click_trans_id = ?, updated_at = ? WHERE id = ?").bind(g('click_trans_id'), now(), p.id).run();
    return answer({ ...base, merchant_prepare_id: p.id, error: 0, error_note: 'Success' });
  }
  // Click tells us the payment failed on its side: the top-up is cancelled
  if (Number(g('error')) < 0) {
    await env.DB.prepare("UPDATE click_payments SET status = 'cancelled', updated_at = ? WHERE id = ? AND status != 'paid'").bind(now(), p.id).run();
    return bad(-9, 'Transaction cancelled');
  }
  await credit(env, p, g('click_trans_id'));
  return answer({ ...base, merchant_confirm_id: p.id, error: 0, error_note: 'Success' });
}

// ---------------------------------------------------------------- development: a stand-in for the Click page
export async function devPage(env, id, method) {
  if (env.DEV !== '1') fail(404, 'not_found', 'Topilmadi');
  const p = await env.DB.prepare('SELECT * FROM click_payments WHERE id = ?').bind(id).first();
  if (!p) fail(404, 'not_found', 'To‘lov topilmadi');
  if (method === 'POST' && p.status !== 'paid') await credit(env, p, 'dev-' + p.id);
  const paid = method === 'POST' || p.status === 'paid';
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Click (sinov)</title>
<body style="font:16px system-ui;padding:24px;text-align:center"><p>Click sinov to‘lovi</p><h1>${p.amount.toLocaleString('ru-RU')} so‘m</h1>
${paid ? '<p>To‘landi. Ilovaga qayting.</p>' : `<form method="post"><button style="font:inherit;padding:14px 28px;border-radius:24px;border:0;background:#C6F432">To‘lash</button></form>`}</body>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

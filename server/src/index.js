import { adminRoute, defaultDocuments } from './admin.js';
import * as app from './application.js';
import { ADMIN_HTML } from './admin-page.js';
import { EATS_ADMIN_HTML } from './eats-admin-page.js';
import { SUPPORT_HTML } from './support-page.js';
import * as bk from './bookings.js';
import { HALL_SERVICES, ORDER_OPTIONS, STUDIO_CATS, HttpError, errorResponse, fail, json, normPhone, now, sha256hex, signToken, verifyToken, loadSettings, safeEqual } from './lib.js';
import { sendSms, smsConfigured } from './route.js';
import * as geo from './geo.js';
import * as inbox from './inbox.js';
import { checkPromo } from './promo.js';
import * as sch from './scheduled.js';
import * as ud from './userdata.js';
import * as vd from './vendors.js';
import * as ow from './owner.js';
import { acceptTimer, eatsRoute } from './eats.js';
import { deleteAccount } from './account.js';
import { eatsOwnerRoute } from './eats-admin.js';
import { eatsOwnerPhoto, ephotoGet } from './eats-owner.js';
import * as click from './click.js';
import { driverBalanceView, unpaidTrip, walletView } from './money.js';
import { passView } from './pass.js';
import * as tg from './telegram.js';
import * as dsub from './driversub.js';
import * as dkinds from './driverkinds.js';
import { shareOnStart, shareSms, sos } from './contacts.js';
import { rideCheckAnswer } from './ridecheck.js';
import { assistantChat, assistantClose, assistantMessages, assistantStatus, supportPhotoGet } from './assistant.js';
import { staffRoute } from './staff.js';
import { laymAdd, laymList } from './laym.js';
import { createShare, trackData, TRACK_HTML } from './share.js';
import * as pushes from './push.js';
import { savePin, surgeAt } from './surge.js';
import { nearbyCars } from './nearby.js';
import { openCars, openEats, openGateway, openSocket } from './live.js';

const LANGUAGES = [{ code: 'uz', name: 'O‘zbekcha' }, { code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }];

export default {
  async fetch(req, env, ctx) {
    try {
      return await handle(req, env, ctx);
    } catch (e) {
      if (e instanceof HttpError) return errorResponse(e);
      console.log('error', (e && e.stack) || e);
      return json({ error: { code: 'server', message: 'Server xatosi' } }, 500);
    }
  },
};

/** Work that may finish after the answer has gone (the SMS to the contacts): the Worker keeps it alive. Its failure is only logged. */
function later(ctx, p) {
  const q = p.catch((e) => console.log('later', (e && e.message) || e));
  if (ctx?.waitUntil) ctx.waitUntil(q);
  return q;
}

/** taxi-live's questions (src/live-do.js): a driver's place over his socket, a searching booking's timer, the SMS gateway phone. */
async function internal(env, what, req) {
  const given = req.headers.get('X-Internal') || '';
  if (!env.INTERNAL_KEY || !given || !(await safeEqual(given, env.INTERNAL_KEY))) fail(401, 'unauthorized', 'internal');
  const b = await req.json().catch(() => ({}));
  if (what === 'pos') {
    const driver = await env.DB.prepare('SELECT d.* FROM drivers d JOIN users u ON u.id = d.user_id WHERE d.user_id = ? AND u.blocked = 0').bind(Number(b.u)).first();
    // the answer carries the plan: what taxi-live may do with this driver's next reports by itself (src/live-do.js)
    if (driver) return json(await bk.reportLocation(env, driver, { lat: Number(b.lat), lng: Number(b.lng), heading: Number.isFinite(b.heading) ? b.heading : null }, 'socket'));
    return json({ ok: true });
  }
  if (what === 'plan') return json({ at: await bk.nextTickAt(env, Number(b.id)) });
  // tests only (test/e2e.mjs runs with --var TEST_HOOKS:1; production never has it): a statement on the database, to move a trip's clock
  if (what === 'sql' && env.TEST_HOOKS === '1') {
    await env.DB.prepare(String(b.q ?? '')).run();
    return json({ ok: true });
  }
  // taxi-live's timers (src/live.js watchTimer): a ride booked ahead, an Eats order waiting for the restaurant
  if (what === 'timer') {
    const id = Number(b.id);
    if (b.kind === 'sch') return json({ at: await sch.scheduleTimer(env, id, !!b.plan) });
    if (b.kind === 'eats') return json({ at: await acceptTimer(env, id, !!b.plan) });
    return json({ at: null });
  }
  if (what === 'tick') {
    await bk.tick(env, Number(b.id));
    return json({ at: await bk.nextTickAt(env, Number(b.id)) });
  }
  const sms = await import('./smsgw.js');
  if (what === 'sms/take') return json({ rows: await sms.takeQueued(env.DB), waiting: await sms.waiting(env.DB) });
  if (what === 'sms/sent') {
    await sms.markSent(env.DB, Number(b.id), !!b.ok, b.error);
    return json({ ok: true });
  }
  if (what === 'sms/in') {
    await sms.received(env, String(b.from ?? ''), String(b.text ?? ''));
    return json({ ok: true });
  }
  fail(404, 'not_found', 'internal');
}

async function handle(req, env, ctx) {
  const url = new URL(req.url);
  const p = url.pathname;
  const m = req.method;
  if (p === '/health') return json({ ok: true });
  // taxi-live (the sockets' Worker, src/live-do.js) asks what a note means: only over its service binding, with the shared secret
  if (p.startsWith('/internal/') && m === 'POST') return internal(env, p.slice('/internal/'.length), req);
  // the staff (support operators, admins): their own logins, the Support website's API and socket (src/staff.js)
  if (p.startsWith('/staff/api/') || p === '/staff/live') return staffRoute(req, env, url);
  const tp = p.match(/^\/t\/([0-9a-f]{32})(\/data)?$/);
  if (tp && m === 'GET') {
    if (tp[2]) return json(await trackData(env, tp[1]));
    return new Response(TRACK_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  }
  if (p === '/admin/eats' || p === '/admin/eats/') return new Response(EATS_ADMIN_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  // the operators' Support website (src/support-page.js; its API is /staff/api/*)
  if (p === '/support' || p === '/support/') return new Response(SUPPORT_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' } });
  if (p === '/admin' || p === '/admin/') return new Response(ADMIN_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  if (p.startsWith('/admin/api/')) return adminRoute(req, env, url);
  const ph = p.match(/^\/photo\/(\d+)\/(face|car)$/);
  if (ph && m === 'GET') return ud.photoGet(env, Number(ph[1]), ph[2]);
  const ep = p.match(/^\/ephoto\/(\d+)$/);
  if (ep && m === 'GET') return ephotoGet(env, Number(ep[1]));
  const vp = p.match(/^\/vphoto\/(\d+)$/);
  if (vp && m === 'GET') return vd.vphotoGet(env, Number(vp[1]));
  // Click calls these two itself (signed); /click/dev/<id> stands in for the Click page on a development server
  const ck = p.match(/^\/click\/(prepare|complete)$/);
  if (ck && m === 'POST') return click.clickCallback(env, req, ck[1]);
  const cd = p.match(/^\/click\/dev\/(\d+)$/);
  if (cd && (m === 'GET' || m === 'POST')) return click.devPage(env, Number(cd[1]), m);
  // Telegram's calls to the bot (signing in with Telegram)
  if (p === '/tg/webhook' && m === 'POST') return tg.tgWebhook(env, req, await readBody(req));
  if (!p.startsWith('/v1/')) fail(404, 'not_found', 'Topilmadi');

  // ---- live updates (src/live.js): a WebSocket per phone; the token comes in the query (a browser socket cannot send headers)
  if (p === '/v1/live' && m === 'GET') {
    const claims = await verifyToken(env, url.searchParams.get('token') || (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
    if (!claims) fail(401, 'unauthorized', 'Kirish kerak');
    const u = await env.DB.prepare('SELECT id, blocked, lang FROM users WHERE id = ?').bind(claims.u).first();
    if (!u || u.blocked) fail(401, 'unauthorized', 'Hisob topilmadi yoki bloklangan');
    return openSocket(req, u.id, claims.r);
  }
  // the SMS gateway phone ("Milliy SMS", src/smsgw.js): its own token, not a person's
  if (p === '/v1/gateway' && m === 'GET') {
    const given = url.searchParams.get('token') || (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!env.SMS_GATEWAY_TOKEN || !given || !(await safeEqual(given, env.SMS_GATEWAY_TOKEN))) fail(401, 'unauthorized', 'Shlyuz kaliti noto‘g‘ri');
    return openGateway(req);
  }
  // the cars near, for the passenger's map: one socket to the city cell of his pickup
  if (p === '/v1/live/cars' && m === 'GET') {
    const claims = await verifyToken(env, url.searchParams.get('token') || (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
    if (!claims) fail(401, 'unauthorized', 'Kirish kerak');
    if (claims.r !== 'passenger') fail(403, 'forbidden', 'Bu amal uchun ruxsat yo‘q');
    const u = await env.DB.prepare('SELECT id, blocked FROM users WHERE id = ?').bind(claims.u).first();
    if (!u || u.blocked) fail(401, 'unauthorized', 'Hisob topilmadi yoki bloklangan');
    const lat = Number(url.searchParams.get('lat')), lng = Number(url.searchParams.get('lng'));
    if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) fail(400, 'bad_point', 'Joylashuv noto‘g‘ri');
    return openCars(req, u.id, lat, lng);
  }
  // a customer's Eats screen: the restaurants' and dishes' changes near its delivery point, as they happen (src/live.js openEats)
  if (p === '/v1/live/eats' && m === 'GET') {
    const claims = await verifyToken(env, url.searchParams.get('token') || (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
    if (!claims) fail(401, 'unauthorized', 'Kirish kerak');
    const u = await env.DB.prepare('SELECT id, blocked FROM users WHERE id = ?').bind(claims.u).first();
    if (!u || u.blocked) fail(401, 'unauthorized', 'Hisob topilmadi yoki bloklangan');
    const lat = Number(url.searchParams.get('lat')), lng = Number(url.searchParams.get('lng'));
    if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) fail(400, 'bad_point', 'Joylashuv noto‘g‘ri');
    return openEats(req, u.id, lat, lng);
  }

  // a passenger left something in the car: the driver answers "found" / "not found" (src/inbox.js)
  if (p === '/v1/driver/lost' && m === 'GET') {
    const { driver } = await auth(env, req, 'driver');
    return json(await inbox.driverLostList(env, driver));
  }
  const dl = p.match(/^\/v1\/driver\/lost\/(\d+)$/);
  if (dl && m === 'POST') {
    const { driver } = await auth(env, req, 'driver');
    return json(await inbox.driverLostAnswer(env, driver, dl[1], await req.json().catch(() => ({}))));
  }
  const pp = p.match(/^\/v1\/driver\/photo\/(face|car)$/);
  if (pp && m === 'PUT') {
    const { user } = await auth(env, req, 'driver');
    return json(await ud.photoPut(env, user.id, pp[1], req));
  }
  // a photo of a document for the application (kept in R2, only the admin sees it)
  const dd = p.match(/^\/v1\/driver\/docs\/([a-z_0-9]+)$/);
  if (dd && m === 'PUT') {
    const { driver } = await auth(env, req, 'driver');
    return json(await app.docPut(env, driver, dd[1], req));
  }
  // a restaurant's or a dish's picture from the owner's phone (src/eats-owner.js)
  if (p === '/v1/owner/eats/photo' && m === 'POST') {
    const { user } = await auth(env, req, 'owner');
    return json(await eatsOwnerPhoto(env, user, url, req), 201);
  }
  const op = p.match(/^\/v1\/owner\/halls\/(\d+)\/photos$/);
  if (op && m === 'POST') {
    const { user } = await auth(env, req, 'owner');
    return json(await ow.photoAdd(env, user, Number(op[1]), req), 201);
  }
  const body = m === 'POST' || m === 'PUT' || m === 'PATCH' ? await readBody(req) : {};

  // ---- no sign-in
  if (p === '/v1/auth/otp/start' && m === 'POST') return json(await otpStart(env, body));
  if (p === '/v1/auth/otp/verify' && m === 'POST') return json(await otpVerify(env, body));
  // signing in with Telegram: the app gets a link to the bot, the person shares his number there, the app asks until it is done
  if (p === '/v1/auth/tg/start' && m === 'POST') return json(await tg.tgStart(env, body), 201);
  const tgs = p.match(/^\/v1\/auth\/tg\/([0-9a-f]{32})$/);
  if (tgs && m === 'GET') return json(await tg.tgStatus(env, tgs[1], signInPhone));
  if (p === '/v1/config' && m === 'GET') return json(await config(env));

  // ---- push token of any of the three apps: any signed-in user
  if ((p === '/v1/push/token' || p === '/v1/push/token/delete') && m === 'POST') {
    const claims = await verifyToken(env, (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
    if (!claims) fail(401, 'unauthorized', 'Kirish kerak');
    const u = await env.DB.prepare('SELECT id, blocked FROM users WHERE id = ?').bind(claims.u).first();
    if (!u || u.blocked) fail(401, 'unauthorized', 'Hisob topilmadi yoki bloklangan');
    return json(p === '/v1/push/token' ? await pushes.saveToken(env.DB, u.id, body) : await pushes.dropToken(env.DB, u.id, body));
  }

  // ---- the passenger's app opened, or its pickup moved: a pin (demand for prices that follow it)
  if (p === '/v1/pin' && m === 'POST') {
    const claims = await verifyToken(env, (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
    if (!claims) fail(401, 'unauthorized', 'Kirish kerak');
    await savePin(env.DB, claims.u, body);
    const s = await loadSettings(env.DB);
    return json({ ok: true, surge: await surgeAt(env.DB, s, Number(body.lat), Number(body.lng), claims.u) });
  }

  // ---- address search: any signed-in user
  if ((p === '/v1/geocode' || p === '/v1/reverse') && m === 'GET') {
    const claims = await verifyToken(env, (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
    if (!claims) fail(401, 'unauthorized', 'Kirish kerak');
    const u = await env.DB.prepare('SELECT id, blocked FROM users WHERE id = ?').bind(claims.u).first();
    if (!u || u.blocked) fail(401, 'unauthorized', 'Hisob topilmadi yoki bloklangan');
    const num = (k) => (url.searchParams.has(k) ? Number(url.searchParams.get(k)) : NaN);
    try {
      // the addresses in the app's language (sent with the request), else the account's
      const ylang = geo.yandexLang(url.searchParams.get('lang') || u.lang);
      if (p === '/v1/geocode') return json({ places: await geo.search(env, u.id, url.searchParams.get('q'), { lat: num('lat'), lng: num('lng') }, ylang) });
      return json({ place: await geo.reverse(env, u.id, num('lat'), num('lng'), ylang) });
    } catch (e) {
      if (e instanceof HttpError) throw e;
      console.log('geocoder failed', (e && e.message) || e);
      fail(502, 'geocoder', 'Manzil qidirish xizmati javob bermadi' + (env.DEV ? ' [' + ((e && e.message) || e) + ']' : ''));
    }
  }

  // ---- the driver's phone
  if (p.startsWith('/v1/driver/')) {
    const { user, driver } = await auth(env, req, 'driver');
    if (p === '/v1/driver/me' && m === 'GET') {
      const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM bookings WHERE driver_id = ? AND status = 'COMPLETED'").bind(user.id).first();
      return json({ user: userView(user), driver: { ...driverProfile(driver), trips_total: n.n, since: driver.created_at, photos: await ud.photoUrls(env.DB, user.id) } });
    }
    if (p === '/v1/driver/me' && m === 'PATCH') {
      const lang = ['uz', 'ru', 'en', 'qq'].includes(body.lang) ? body.lang : user.lang;
      const name = body.name === undefined ? user.name : String(body.name).trim().slice(0, 80);
      await env.DB.prepare('UPDATE users SET lang = ?, name = ? WHERE id = ?').bind(lang, name, user.id).run();
      // the car and the class are no longer changed here: the application (the class is set by the admin)
      const d = driver;
      return json({ user: userView({ ...user, lang, name }), driver: driverProfile(d) });
    }
    if (p === '/v1/driver/balance' && m === 'GET') return json(await driverBalanceView(env, driver));
    if (p === '/v1/driver/trips' && m === 'GET') return json({ trips: await bk.driverTrips(env, driver, Number(url.searchParams.get('limit')) || 30) });
    const dtp = p.match(/^\/v1\/driver\/trips\/(\d+)$/);
    if (dtp && m === 'GET') return json(await bk.driverTripDetail(env, driver, dtp[1]));
    if (p === '/v1/driver/earnings' && m === 'GET') return json(await bk.driverEarnings(env, driver));
    const cm = p.match(/^\/v1\/driver\/bookings\/(\d+)\/messages$/);
    if (cm) {
      const bk0 = await bk.getBooking(env.DB, Number(cm[1]));
      if (!bk0 || bk0.driver_id !== driver.user_id) fail(404, 'not_found', 'Buyurtma topilmadi');
      if (m === 'GET') return json({ messages: await bk.chatList(env, bk0, 'driver', Number(url.searchParams.get('after')) || 0) });
      if (m === 'POST') return json({ message: await bk.chatSend(env, bk0, 'driver', body.text) }, 201);
    }
    if (p === '/v1/driver/reports' && m === 'POST') return json(await addReport(env, user, 'driver', body), 201);
    const rp = p.match(/^\/v1\/driver\/bookings\/(\d+)\/rate$/);
    if (rp && m === 'POST') return json(await bk.ratePassenger(env, driver, Number(rp[1]), body.stars));
    if (p === '/v1/driver/status' && m === 'POST') { await bk.setOnline(env, driver, !!body.online); return json({ ok: true, status: body.online ? 'online' : 'offline' }); }
    if (p === '/v1/driver/location' && m === 'POST') return json(await bk.reportLocation(env, driver, body));
    if (p === '/v1/driver/offer' && m === 'GET') {
      await sch.releaseDue(env);
      return json({ offer: await bk.currentOffer(env, driver) });
    }
    // the kinds he works in (a taxi, deliveries, cargo): applied for here, approved by the admin one by one
    if (p === '/v1/driver/kinds' && m === 'GET') return json(await dkinds.kindsView(env, driver));
    // the application (name, licence date, car, kinds, photos): the class is the admin's to set, so the old per-kind form is gone
    if (p === '/v1/driver/apply' && m === 'POST') fail(410, 'use_application', 'Ilovani yangilang: ariza endi boshqacha topshiriladi');
    if (p === '/v1/driver/application' && m === 'GET') return json(await app.applicationView(env, driver));
    if (p === '/v1/driver/application' && m === 'PUT') return json(await app.applicationSave(env, driver, body));
    if (p === '/v1/driver/application/submit' && m === 'POST') return json(await app.applicationSubmit(env, driver));
    const dkd = p.match(/^\/v1\/driver\/kinds\/(taxi|delivery|cargo)$/);
    if (dkd && m === 'DELETE') return json(await dkinds.withdrawKind(env, driver, dkd[1]));
    // an approved kind on or off for a while (the chips on his home screen)
    if (dkd && m === 'PUT') return json(await dkinds.toggleKind(env, driver, dkd[1], body.on !== false));
    // the subscription (instead of a commission): its state in server time, paid on Click's page
    if (p === '/v1/driver/sub' && m === 'GET') return json(await dsub.subView(env, driver));
    if (p === '/v1/driver/sub/buy' && m === 'POST') return json(await click.createDriverSubPayment(env, driver, url.origin, body.plan), 201);
    const dp = p.match(/^\/v1\/driver\/payments\/(\d+)$/);
    if (dp && m === 'GET') return json(await click.topupStatus(env, { id: driver.user_id }, Number(dp[1])));
    if (p === '/v1/driver/active' && m === 'GET') return json({ booking: await bk.activeForDriver(env, driver) });
    const act = p.match(/^\/v1\/driver\/bookings\/(\d+)\/(accept|decline|arrived|start|finish|cancel)$/);
    if (act && m === 'POST') {
      const id = Number(act[1]);
      if (act[2] === 'accept') return json({ booking: await bk.acceptOffer(env, driver, id) });
      if (act[2] === 'decline') return json(await bk.declineOffer(env, driver, id));
      if (act[2] === 'arrived') return json({ booking: await bk.arrived(env, driver, id) });
      if (act[2] === 'start') {
        const booking = await bk.start(env, driver, id);
        later(ctx, shareOnStart(env, id, url.origin));
        return json({ booking });
      }
      if (act[2] === 'finish') return json({ booking: await bk.finish(env, driver, id, body.code, body.route) });
      return json(await bk.cancelByDriver(env, driver, id, Number(body.reason_id) || null));
    }
    fail(404, 'not_found', 'Topilmadi');
  }

  // ---- the hall owner's phone
  if (p.startsWith('/v1/owner/')) {
    const { user } = await auth(env, req, 'owner');
    // Eats: the restaurant owner's orders and switches (src/eats-admin.js)
    if (p.startsWith('/v1/owner/eats/')) return eatsOwnerRoute(env, user, p, m, body, url);
    if (p === '/v1/owner/me' && m === 'GET') return json(await ow.ownerMe(env, user));
    if (p === '/v1/owner/me' && m === 'PATCH') {
      const lang = ['uz', 'ru', 'en'].includes(body.lang) ? body.lang : user.lang;
      const name = body.name === undefined ? user.name : String(body.name).trim().slice(0, 80);
      await env.DB.prepare('UPDATE users SET name = ?, lang = ? WHERE id = ?').bind(name, lang, user.id).run();
      return json(await ow.ownerMe(env, { ...user, name, lang }));
    }
    if (p === '/v1/owner/halls' && m === 'POST') return json({ hall: await ow.saveHall(env, user, null, body) }, 201);
    const oh = p.match(/^\/v1\/owner\/halls\/(\d+)(?:\/(days|busy|photos\/order|photos\/(\d+)))?$/);
    if (oh) {
      const id = Number(oh[1]);
      if (!oh[2] && m === 'PUT') return json({ hall: await ow.saveHall(env, user, id, body) });
      if (!oh[2] && m === 'DELETE') return json(await ow.deleteHall(env, user, id));
      if (oh[2] === 'days' && m === 'GET') return json(await ow.hallDays(env, user, id));
      if (oh[2] === 'busy' && m === 'POST') return json(await ow.hallBusy(env, user, id, body.days, body.on !== false));
      if (oh[2] === 'photos/order' && m === 'POST') return json(await ow.photoOrder(env, user, id, body.ids));
      if (oh[3] && m === 'DELETE') return json(await ow.photoDelete(env, user, id, Number(oh[3])));
    }
    if (p === '/v1/owner/bookings' && m === 'GET') return json({ bookings: await ow.ownerBookings(env, user) });
    const ob = p.match(/^\/v1\/owner\/bookings\/(\d+)\/answer$/);
    if (ob && m === 'POST') return json(await ow.ownerAnswer(env, user, Number(ob[1]), body.status));
    // Milliy Biznes's month (one for all his places), paid on Click's page; its status is asked as a top-up's (/v1/owner/topup/<id>).
    // The old per-place address (an app not updated yet) pays the same month.
    const vp = p.match(/^\/v1\/owner\/halls\/(\d+)\/pay$/);
    if ((p === '/v1/owner/sub/pay' || vp) && m === 'POST') return json(await click.createBizSubPayment(env, user, url.origin), 201);
    if (p === '/v1/owner/wallet' && m === 'GET') return json(await ow.ownerWallet(env, user));
    if (p === '/v1/owner/topup' && m === 'POST') return json(await click.createTopup(env, user, body.amount, url.origin), 201);
    const ot = p.match(/^\/v1\/owner\/topup\/(\d+)$/);
    if (ot && m === 'GET') return json(await click.topupStatus(env, user, Number(ot[1])));
    fail(404, 'not_found', 'Topilmadi');
  }

  // ---- Milliy Assistant and the operators answering in the same chat (src/assistant.js): each app has its own chat, and the token's
  // role says which app it is (a passenger: Milliy Go, a driver: Milliy Driver, an owner: Milliy Biznes)
  if (p.startsWith('/v1/assistant/')) {
    const claims = await verifyToken(env, (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
    if (!claims) fail(401, 'unauthorized', 'Kirish kerak');
    const { user } = await auth(env, req, claims.r);
    const app = claims.r === 'driver' ? 'driver' : claims.r === 'owner' ? 'biznes' : 'go';
    if (p === '/v1/assistant/status' && m === 'GET') return json(await assistantStatus(env));
    if (p === '/v1/assistant/chat' && m === 'POST') return assistantChat(env, user, body, app);
    const ac = p.match(/^\/v1\/assistant\/chat\/(\d+)$/);
    if (ac && m === 'GET') return json(await assistantMessages(env, user, ac[1], url.searchParams.get('after')));
    // an operator's photo in the person's own chat
    const ai = p.match(/^\/v1\/assistant\/image\/(\d+)$/);
    if (ai && m === 'GET') return supportPhotoGet(env, ai[1], user.id);
    const ad = p.match(/^\/v1\/assistant\/conversations\/(\d+)$/);
    if (ad && m === 'DELETE') return json(await assistantClose(env, user, ad[1]));
    fail(404, 'not_found', 'Topilmadi');
  }

  // ---- the passenger's phone
  const { user } = await auth(env, req, 'passenger');
  // Eats: restaurants, menus, orders (src/eats.js)
  const eatsRes = await eatsRoute(env, user, p, m, body, url);
  if (eatsRes) return eatsRes;
  if (p === '/v1/me' && m === 'GET') return json({ user: userView(user), stats: await bk.passengerStats(env, user), wallet: user.wallet ?? 0, laym: user.laym ?? 0, unpaid: (await unpaidTrip(env.DB, user.id)) ?? null });
  if (p === '/v1/laym' && m === 'GET') return json(await laymList(env, user));
  // the customer deletes his account: his data goes, his orders stay (src/account.js)
  if (p === '/v1/me' && m === 'DELETE') return json(await deleteAccount(env, user));
  if (p === '/v1/me' && m === 'PATCH') {
    const lang = ['uz', 'ru', 'en', 'qq'].includes(body.lang) ? body.lang : user.lang;
    const name = body.name === undefined ? user.name : String(body.name).trim().slice(0, 80);
    await env.DB.prepare('UPDATE users SET name = ?, lang = ? WHERE id = ?').bind(name, lang, user.id).run();
    return json({ user: userView({ ...user, name, lang }), stats: await bk.passengerStats(env, user) });
  }
  // where the phone approximately is, when its GPS is off or refused (src/geo.js ipPlace)
  if (p === '/v1/geo/ip' && m === 'GET') return json(geo.ipPlace(req));
  // the cars moving near a point: the passenger's map
  if (p === '/v1/nearby' && m === 'GET') return json(await nearbyCars(env, user, Number(url.searchParams.get('lat')), Number(url.searchParams.get('lng'))));
  // the passenger keeps the demand coefficient he is shown
  if (p === '/v1/quote' && m === 'POST') return json(await bk.quote(env, body, user.id));
  if (p === '/v1/promo/check' && m === 'POST') return json(await checkPromo(env, user, body.code, Number(body.fare) || 0));
  if (p === '/v1/bookings' && m === 'POST') {
    if (body.scheduled_at) return json({ scheduled: await sch.scheduleCreate(env, user, body) }, 201);
    return json({ booking: await bk.createBooking(env, user, body) }, 201);
  }
  if (p === '/v1/scheduled' && m === 'GET') {
    await sch.releaseDue(env);
    return json({ scheduled: await sch.scheduleList(env, user) });
  }
  const sc = p.match(/^\/v1\/scheduled\/(\d+)\/cancel$/);
  if (sc && m === 'POST') return json(await sch.scheduleCancel(env, user, Number(sc[1])));
  if (p === '/v1/halls' && m === 'GET') return json({ halls: await vd.listHalls(env) });
  if (p === '/v1/studios' && m === 'GET') return json({ studios: await vd.listStudios(env), categories: STUDIO_CATS });
  if (p === '/v1/hall-bookings' && m === 'POST') return json({ booking: await vd.createHallBooking(env, user, body) }, 201);
  if (p === '/v1/hall-bookings' && m === 'GET') return json({ bookings: await vd.myHallBookings(env, user) });
  const hb = p.match(/^\/v1\/hall-bookings\/(\d+)\/cancel$/);
  if (hb && m === 'POST') return json(await vd.cancelHallBooking(env, user, Number(hb[1])));
  if (p === '/v1/wallet' && m === 'GET') return json(await walletView(env, user));
  if (p === '/v1/inbox' && m === 'GET') return json(await inbox.inboxList(env, user, Number(url.searchParams.get('limit')) || 50));
  if (p === '/v1/inbox/read' && m === 'POST') return json(await inbox.inboxRead(env, user, body.ids));
  if (p === '/v1/lost-items' && m === 'POST') return json({ item: await inbox.lostCreate(env, user, body) }, 201);
  if (p === '/v1/lost-items' && m === 'GET') return json({ items: await inbox.lostList(env, user) });
  if (p === '/v1/me/data' && m === 'GET') return json(await ud.dataGet(env, user));
  const dk = p.match(/^\/v1\/me\/data\/([a-z_]{1,32})$/);
  if (dk && m === 'PUT') return json(await ud.dataPut(env, user, dk[1], body.value));
  if (p === '/v1/bookings' && m === 'GET') return json({ bookings: await bk.history(env, user, Number(url.searchParams.get('limit')) || 20) });
  if (p === '/v1/bookings/active' && m === 'GET') {
    await sch.releaseDue(env);
    const open = await env.DB.prepare("SELECT id FROM bookings WHERE passenger_id = ? AND status IN ('SEARCHING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS') AND id NOT IN (SELECT booking_id FROM eats_orders WHERE booking_id IS NOT NULL) ORDER BY id DESC LIMIT 1").bind(user.id).first();
    if (open) return json({ booking: await bk.passengerView(env, await bk.tick(env, open.id)), to_rate: null });
    // a finished trip not rated yet (for the "finish" dialog), for half an hour
    const done = await env.DB.prepare("SELECT id FROM bookings WHERE passenger_id = ? AND status = 'COMPLETED' AND rating IS NULL AND finished_at >= ? AND id NOT IN (SELECT booking_id FROM eats_orders WHERE booking_id IS NOT NULL) ORDER BY id DESC LIMIT 1").bind(user.id, now() - 1800).first();
    return json({ booking: null, to_rate: done ? await bk.passengerView(env, await bk.getBooking(env.DB, done.id)) : null });
  }
  // a finished trip by card is paid on Click's page; the app asks after the page is closed whether it went through
  if (p === '/v1/pass' && m === 'GET') return json(await passView(env, user));
  if (p === '/v1/pass/buy' && m === 'POST') return json(await click.createPassPayment(env, user, url.origin, body.plan), 201);
  const bp = p.match(/^\/v1\/bookings\/(\d+)\/pay$/);
  if (bp && m === 'POST') return json(await click.createTripPayment(env, user, Number(bp[1]), url.origin), 201);
  const pay = p.match(/^\/v1\/payments\/(\d+)$/);
  if (pay && m === 'GET') return json(await click.topupStatus(env, user, Number(pay[1])));
  const cpl = p.match(/^\/v1\/bookings\/(\d+)\/compliments$/);
  if (cpl && m === 'GET') return json(await bk.driverCompliments(env, user, Number(cpl[1])));
  const sh = p.match(/^\/v1\/bookings\/(\d+)\/share$/);
  if (sh && m === 'POST') return json(await createShare(env, user, Number(sh[1]), url.origin));
  if (p === '/v1/reports' && m === 'POST') return json(await addReport(env, user, 'passenger', body), 201);
  const so = p.match(/^\/v1\/bookings\/(\d+)\/sos$/);
  if (so && m === 'POST') return json(await sos(env, user, Number(so[1]), url.origin));
  const ss = p.match(/^\/v1\/bookings\/(\d+)\/share-sms$/);
  if (ss && m === 'POST') return json(await shareSms(env, user, Number(ss[1]), body.phones, url.origin));
  // RideCheck's question answered: 'ok' or 'help' (src/ridecheck.js)
  const rc = p.match(/^\/v1\/bookings\/(\d+)\/ridecheck$/);
  if (rc && m === 'POST') return json(await rideCheckAnswer(env, user, Number(rc[1]), String(body.answer ?? ''), url.origin));
  const pm = p.match(/^\/v1\/bookings\/(\d+)\/messages$/);
  if (pm) {
    const bk0 = await bk.getBooking(env.DB, Number(pm[1]));
    if (!bk0 || bk0.passenger_id !== user.id) fail(404, 'not_found', 'Buyurtma topilmadi');
    if (m === 'GET') return json({ messages: await bk.chatList(env, bk0, 'passenger', Number(url.searchParams.get('after')) || 0) });
    if (m === 'POST') return json({ message: await bk.chatSend(env, bk0, 'passenger', body.text) }, 201);
  }
  const one = p.match(/^\/v1\/bookings\/(\d+)(?:\/(cancel|rate))?$/);
  if (one) {
    const id = Number(one[1]);
    if (!one[2] && m === 'GET') {
      const b = await bk.getBooking(env.DB, id);
      if (!b || b.passenger_id !== user.id) fail(404, 'not_found', 'Buyurtma topilmadi');
      return json({ booking: await bk.passengerView(env, await bk.tick(env, id)) });
    }
    if (one[2] === 'cancel' && m === 'POST') return json({ booking: await bk.cancelByPassenger(env, user, id, Number(body.reason_id) || null) });
    if (one[2] === 'rate' && m === 'POST') return json({ booking: await bk.rate(env, user, id, body.stars, { tags: body.tags, tip: body.tip, comment: body.comment }) });
  }
  fail(404, 'not_found', 'Topilmadi');
}

async function readBody(req) {
  const text = await req.text();
  if (text.length > 20000) fail(413, 'too_large', 'So‘rov juda katta');
  if (!text) return {};
  try { return JSON.parse(text); } catch { return fail(400, 'bad_json', 'JSON noto‘g‘ri'); }
}

// ---------------------------------------------------------------- phone + SMS code (as in Taxi 1260: four digits)
const codeHash = (env, phone, code) => sha256hex(`${phone}:${code}:${env.TOKEN_SECRET}`);

async function otpStart(env, body) {
  const phone = normPhone(body.phone);
  if (!phone) fail(400, 'bad_phone', 'Telefon raqami noto‘g‘ri');
  const dev = env.DEV === '1';
  // a production server with no SMS provider cannot deliver a code: say so instead of pretending
  if (!dev && !smsConfigured(env)) fail(503, 'sms_off', 'SMS xizmati sozlanmagan');
  const s = await loadSettings(env.DB);
  const t = now();
  const prev = await env.DB.prepare('SELECT sent_at FROM otp_codes WHERE phone = ?').bind(phone).first();
  if (prev && t - prev.sent_at < s.otp_gap_s) fail(429, 'too_soon', 'Kod yaqinda yuborilgan', { retry_in: s.otp_gap_s - (t - prev.sent_at) });
  const hour = await env.DB.prepare('SELECT COUNT(*) AS n FROM otp_log WHERE phone = ? AND at >= ?').bind(phone, t - 3600).first();
  if (hour.n >= s.otp_per_hour) fail(429, 'too_many_codes', 'Juda ko‘p kod so‘raldi: bir soatdan keyin urinib ko‘ring');
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, '0');
  await env.DB.prepare('INSERT INTO otp_codes (phone, code_hash, expires_at, attempts, sent_at) VALUES (?, ?, ?, 0, ?) ON CONFLICT(phone) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, sent_at = excluded.sent_at')
    .bind(phone, await codeHash(env, phone, code), t + 300, t).run();
  const text = (env.SMS_TEXT || 'Milliy Taxi: tasdiqlash kodi {code}').replace('{code}', code);
  const sent = await sendSms(env, phone, text);
  if (!sent && !dev) {
    // the code never left: drop it, so the passenger can ask again at once
    await env.DB.prepare('DELETE FROM otp_codes WHERE phone = ?').bind(phone).run();
    fail(502, 'sms_failed', 'SMS yuborilmadi, birozdan keyin qayta urinib ko‘ring');
  }
  await env.DB.batch([
    env.DB.prepare('INSERT INTO otp_log (phone, at) VALUES (?, ?)').bind(phone, t),
    env.DB.prepare('DELETE FROM otp_log WHERE at < ?').bind(t - 86400),
  ]);
  // the code is only ever in the answer on a development server
  return { ok: true, retry_in: s.otp_gap_s, sent, ...(dev ? { dev_code: code } : {}) };
}

async function otpVerify(env, body) {
  const phone = normPhone(body.phone);
  const role = body.role === 'driver' ? 'driver' : body.role === 'owner' ? 'owner' : 'passenger';
  if (!phone) fail(400, 'bad_phone', 'Telefon raqami noto‘g‘ri');
  const row = await env.DB.prepare('SELECT * FROM otp_codes WHERE phone = ?').bind(phone).first();
  if (!row || row.expires_at < now()) fail(400, 'no_code', 'Kod topilmadi yoki muddati tugagan');
  if (row.attempts >= 5) fail(429, 'too_many', 'Juda ko‘p urinish: yangi kod so‘rang');
  if (row.code_hash !== (await codeHash(env, phone, String(body.code ?? '').trim()))) {
    await env.DB.prepare('UPDATE otp_codes SET attempts = attempts + 1 WHERE phone = ?').bind(phone).run();
    fail(400, 'wrong_code', 'Kod noto‘g‘ri');
  }
  const out = await signInPhone(env, phone, role, body.register === true);
  // the code is used up only now: a number that cannot sign in as a driver keeps its code, so a retry says the same true thing
  await env.DB.prepare('DELETE FROM otp_codes WHERE phone = ?').bind(phone).run();
  return out;
}

/**
 * A phone that was proved (an SMS code, or Telegram's own contact): the user (made when new; a driver only when registered, or registering),
 * and a session for this app. Throws when this phone may not sign in here.
 */
export async function signInPhone(env, phone, role, register) {
  let user = await env.DB.prepare('SELECT * FROM users WHERE phone = ?').bind(phone).first();
  let isNew = false;
  if (role === 'driver') {
    // drivers are registered by the admin, or register themselves (then they are not verified until the admin lets them work)
    if (!user && register) {
      await env.DB.prepare('INSERT INTO users (phone, created_at) VALUES (?, ?) ON CONFLICT(phone) DO NOTHING').bind(phone, now()).run();
      user = await env.DB.prepare('SELECT * FROM users WHERE phone = ?').bind(phone).first();
      isNew = true;
    }
    if (!user || !(await env.DB.prepare('SELECT 1 FROM drivers WHERE user_id = ?').bind(user.id).first())) {
      if (user && register) {
        await env.DB.prepare('INSERT INTO drivers (user_id, car_model_id, plate, color, verified, documents, created_at) VALUES (?, ?, ?, ?, 0, ?, ?)').bind(user.id, 'go', '', '', JSON.stringify(defaultDocuments(false, 'Yuborilmagan')), now()).run();
        isNew = true;
      } else fail(403, 'not_a_driver', 'Bu raqam haydovchi sifatida ro‘yxatdan o‘tmagan');
    }
  } else if (!user) {
    await env.DB.prepare('INSERT INTO users (phone, created_at) VALUES (?, ?) ON CONFLICT(phone) DO NOTHING').bind(phone, now()).run();
    user = await env.DB.prepare('SELECT * FROM users WHERE phone = ?').bind(phone).first();
    isNew = true;
    // a new passenger's welcome laym
    if (role === 'passenger') {
      const s = await loadSettings(env.DB);
      if (s.laym_welcome > 0) {
        await laymAdd(env.DB, user.id, s.laym_welcome, 'welcome', null, 'Xush kelibsiz');
        await inbox.notify(env.DB, user.id, 'info', 'Sizga ' + s.laym_welcome + ' laym sovg‘a', 'Karta bilan to‘langan safarda laym bilan to‘lashingiz mumkin');
      }
    }
  }
  if (user.blocked) fail(403, 'blocked', 'Hisob bloklangan');
  return { token: await signToken(env, { u: user.id, r: role }), user: userView(user), is_new: isNew };
}

async function auth(env, req, role) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const c = await verifyToken(env, token);
  if (!c) fail(401, 'unauthorized', 'Kirish kerak');
  if (c.r !== role) fail(403, 'forbidden', 'Bu amal uchun ruxsat yo‘q');
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(c.u).first();
  if (!user || user.blocked) fail(401, 'unauthorized', 'Hisob topilmadi yoki bloklangan');
  if (role !== 'driver') return { user };
  const driver = await env.DB.prepare('SELECT * FROM drivers WHERE user_id = ?').bind(user.id).first();
  if (!driver) fail(403, 'not_a_driver', 'Haydovchi topilmadi');
  return { user, driver };
}

const userView = (u) => ({ id: u.id, phone: u.phone, name: u.name, lang: u.lang });
const driverProfile = (d) => ({
  car_model_id: d.car_model_id, plate: d.plate, color: d.color, status: d.status, verified: !!d.verified, blocked: !!d.blocked,
  rating: d.rating_count ? Math.round((d.rating_sum / d.rating_count) * 100) / 100 : null, rating_count: d.rating_count,
  documents: JSON.parse(d.documents || '[]'), balance: d.balance ?? 0,
});

async function config(env) {
  const [models, reasons, s, sugg] = await Promise.all([
    env.DB.prepare('SELECT id, name, seats, image, category, info, start_fee, per_km, per_min_drive, per_min_wait, min_fare FROM car_models WHERE enabled = 1 ORDER BY sort, name').all(),
    env.DB.prepare('SELECT id, side, uz, ru, en, qq FROM cancel_reasons WHERE enabled = 1 ORDER BY side, sort').all(),
    loadSettings(env.DB),
    env.DB.prepare('SELECT * FROM suggestions WHERE enabled = 1 ORDER BY sort, id').all(),
  ]);
  return {
    languages: LANGUAGES,
    currency: 'UZS',
    car_models: models.results.map((m) => ({ ...m, info: JSON.parse(m.info || '{}') })),
    order_options: ORDER_OPTIONS,
    hall_services: HALL_SERVICES,
    laym: { pct: s.laym_pct, max_pct: s.laym_max_pct },
    pass: { price: s.pass_price, days: s.pass_days },
    cancel_fee: s.cancel_fee,
    cancel_free_s: s.cancel_free_s,
    cancel_reasons: {
      passenger: reasons.results.filter((r) => r.side === 'passenger').map(({ id, uz, ru, en, qq }) => ({ id, uz, ru, en: en || uz, qq })),
      driver: reasons.results.filter((r) => r.side === 'driver').map(({ id, uz, ru, en, qq }) => ({ id, uz, ru, en: en || uz, qq })),
    },
    offer_seconds: s.offer_seconds,
    suggestions: sugg.results.map(suggestionView),
  };
}

/** A suggestion tile as the app wants it: the texts by language ({en, uz, ru}). */
const suggestionView = (r) => ({
  id: r.id, kind: r.kind, class_id: r.class_id, icon: r.icon,
  label: { en: r.label_en, uz: r.label_uz || r.label_en, ru: r.label_ru || r.label_en },
  sub: { en: r.sub_en, uz: r.sub_uz || r.sub_en, ru: r.sub_ru || r.sub_en },
  tag: { en: r.tag_en, uz: r.tag_uz || r.tag_en, ru: r.tag_ru || r.tag_en },
});

/** A safety report: what felt wrong, optionally about a booking the person took part in. */
async function addReport(env, user, role, body) {
  const text = String(body.text ?? '').trim().slice(0, 1000);
  if (text.length < 3) fail(400, 'empty', 'Nima bo‘lganini yozing');
  let bid = null;
  if (body.booking_id) {
    const col = role === 'passenger' ? 'passenger_id' : 'driver_id';
    const b = await env.DB.prepare(`SELECT id FROM bookings WHERE id = ? AND ${col} = ?`).bind(Number(body.booking_id), user.id).first();
    if (!b) fail(404, 'not_found', 'Buyurtma topilmadi');
    bid = b.id;
  }
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE user_id = ? AND created_at >= ?').bind(user.id, now() - 3600).first();
  if (n.n >= 10) fail(429, 'too_many', 'Juda ko‘p murojaat: keyinroq urinib ko‘ring');
  const r = await env.DB.prepare('INSERT INTO reports (user_id, role, booking_id, text, created_at) VALUES (?, ?, ?, ?, ?)').bind(user.id, role, bid, text, now()).run();
  return { id: r.meta.last_row_id, ok: true };
}

// The admin API (/admin/api/*), called with the admin password as a Bearer token: car models and their tariffs, drivers, settings,
// and a look at the bookings.
import { notify } from './inbox.js';
import { eatsAdminRoute } from './eats-admin.js';
import { driverCard, restaurantCard } from './admincards.js';
import { addLedger, adminAdjust } from './money.js';
import { cancelBooking } from './bookings.js';
import { laymAdmin } from './laym.js';
import { passExtend } from './pass.js';
import { subExtend, subTrial } from './driversub.js';
import { bizExtend, bizSet } from './bizsub.js';
import { adminKind, adminKinds, adminSetClass, settle as settleKinds } from './driverkinds.js';
import { adminAnswerApplication, adminApplications, adminDoc } from './application.js';
import { adminAnswer, adminBusy, adminHallBookings, adminSaveVendor, adminVendors } from './vendors.js';
import { fail, json, normPhone, now, safeEqual } from './lib.js';
import { carGone } from './live.js';
import { adminSupportChat, adminSupportChats, adminSupportReply } from './assistant.js';
import { AI_SETTING_KEYS, aiAdminSave, aiAdminView } from './aikey.js';
import { adminStaff, audit, staffAdmin } from './staff.js';
import { push } from './push.js';
import { adminSms } from './smsgw.js';

const int = (v, d) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : d);
/** The checklist a new driver starts with; the admin ticks items off in PUT /admin/api/drivers/:id {documents: [...]}. */
// the passport, the licence and the car's papers are needed; the insurance (OSAGO) and the car inspection are optional
export const defaultDocuments = (ok, wait = 'Tekshiruvda') => [
  ['Pasport', false], ['Haydovchilik guvohnomasi', false], ['Texnik pasport', false], ['Sug‘urta (OSAGO)', true], ['Mashina ko‘rigi', true],
].map(([label, optional]) => ({ label, ok: ok && !optional, detail: optional ? 'Ixtiyoriy' : ok ? 'Tasdiqlangan' : wait, optional }));
const flag = (v) => (v === false || v === 0 || v === '0' ? 0 : 1);

export async function adminRoute(req, env, url) {
  const given = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  // an admin's own login (staff of the admin role, src/staff.js), or the shared ADMIN_PASSWORD (to make the first admin)
  const shared = !!env.ADMIN_PASSWORD && !!given && (await safeEqual(given, env.ADMIN_PASSWORD));
  const staff = shared ? null : await staffAdmin(env, given);
  if (!shared && !staff) fail(401, 'unauthorized', 'Parol noto‘g‘ri');
  const [section, id] = url.pathname.slice('/admin/api/'.length).split('/').map(decodeURIComponent);
  // every change an admin makes is known by whom
  if (staff && req.method !== 'GET') await audit(env.DB, staff.id, 'admin_' + req.method.toLowerCase(), section + (id ? ':' + id : ''));
  // Eats (restaurants, menus, orders, reports): src/eats-admin.js
  if (section === 'eats') return eatsAdminRoute(env, req, url);
  const db = env.DB;
  const m = req.method;
  const body = m === 'POST' || m === 'PUT' ? await req.json().catch(() => fail(400, 'bad_json', 'JSON noto‘g‘ri')) : null;

  if (section === 'state' && m === 'GET') {
    const [models, drivers, reasons, settings, counts, reports, suggestions, promos, lost, vendors, hallBookings, driverKinds] = await Promise.all([
      db.prepare('SELECT * FROM car_models ORDER BY sort, name').all(),
      db.prepare('SELECT d.*, u.phone, u.name, u.blocked AS user_blocked FROM drivers d JOIN users u ON u.id = d.user_id ORDER BY d.created_at DESC').all(),
      db.prepare('SELECT * FROM cancel_reasons ORDER BY side, sort').all(),
      db.prepare('SELECT key, value FROM settings ORDER BY key').all(),
      db.prepare('SELECT status, COUNT(*) AS n FROM bookings WHERE created_at >= ? GROUP BY status').bind(now() - 86400).all(),
      db.prepare("SELECT r.id, r.role, r.booking_id, r.text, r.status, r.created_at, u.phone FROM reports r JOIN users u ON u.id = r.user_id ORDER BY (r.status = 'new') DESC, r.id DESC LIMIT 30").all(),
      db.prepare('SELECT * FROM suggestions ORDER BY sort, id').all(),
      db.prepare('SELECT p.*, (SELECT COUNT(*) FROM promo_uses u WHERE u.code = p.code) AS used FROM promos p ORDER BY p.code').all(),
      db.prepare("SELECT l.id, l.booking_id, l.text, l.status, l.reply, l.created_at, u.phone FROM lost_items l JOIN users u ON u.id = l.user_id ORDER BY (l.status = 'open') DESC, l.id DESC LIMIT 30").all(),
      adminVendors(db),
      adminHallBookings(db),
      adminKinds(db),
    ]);
    return json({ car_models: models.results, drivers: drivers.results, cancel_reasons: reasons.results, settings: Object.fromEntries(settings.results.filter((r) => !AI_SETTING_KEYS.includes(r.key)).map((r) => [r.key, r.value])), last_24h: Object.fromEntries(counts.results.map((r) => [r.status, r.n])), reports: reports.results, suggestions: suggestions.results, promos: promos.results, lost_items: lost.results, vendors, hall_bookings: hallBookings, driver_kinds: driverKinds });
  }

  // Milliy Assistant's chats handed to a person (src/assistant.js): the list, one chat, an answer or closing it
  if (section === 'support-chats' && m === 'GET') return json(id ? await adminSupportChat(db, id) : await adminSupportChats(db));
  if (section === 'support-chats' && id && m === 'POST') return json(await adminSupportReply(env, id, body));
  // the AI assistant: on/off, the model, the Gemini key (kept encrypted, never shown again: src/aikey.js)
  // the staff: support operators and admins with their own logins, and what they looked at (src/staff.js)
  if (section === 'staff') return json(await adminStaff(env, m, id, body));
  if (section === 'ai' && m === 'GET') return json(await aiAdminView(env));
  if (section === 'ai' && m === 'POST') return json(await aiAdminSave(env, body));

  // the SMS gateway phone: on or not, and the last texts both ways (src/smsgw.js)
  if (section === 'sms' && m === 'GET') return json(await adminSms(env));

  // the prices asked, newest first (src/bookings.js quote): ?phone= one passenger's, ?limit= how many (at most 500)
  if (section === 'quotes' && m === 'GET') {
    const phone = url.searchParams.get('phone');
    const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 100));
    const { results } = phone
      ? await db.prepare('SELECT q.*, u.phone FROM quote_log q LEFT JOIN users u ON u.id = q.user_id WHERE u.phone = ? ORDER BY q.id DESC LIMIT ?').bind(normPhone(phone) ?? phone, limit).all()
      : await db.prepare('SELECT q.*, u.phone FROM quote_log q LEFT JOIN users u ON u.id = q.user_id ORDER BY q.id DESC LIMIT ?').bind(limit).all();
    return json({ quotes: results.map((q) => ({ ...q, fares: JSON.parse(q.fares || '{}') })) });
  }

  if (section === 'settings' && m === 'PUT') {
    const allowed = ['dispatch_radius_km', 'offer_seconds', 'search_timeout_s', 'driver_fresh_s', 'round_to', 'otp_gap_s', 'otp_per_hour', 'fixed_price', 'free_wait_s', 'cancel_fee', 'cancel_free_s', 'schedule_lead_s', 'min_balance', 'hall_sub_price', 'hall_trial_days', 'laym_pct', 'laym_max_pct', 'laym_welcome', 'pass_price', 'pass_days', 'pass_wait_s', 'pass_wait_now_s', 'pass_year_price', 'pass_year_days', 'schedule_markup_pct', 'wait_per_min', 'wait_per_min_ahead', 'driver_subs', 'driver_sub_day', 'driver_sub_week', 'driver_sub_month', 'driver_trial_days', 'studio_sub_price', 'studio_trial_days', 'surge_on', 'surge_max', 'surge_k', 'surge_radius_km', 'pin_ttl_s', 'surge_hold_s', 'surge_lock_s', 'chain_on', 'chain_near_m', 'chain_radius_km', 'surge_min_demand', 'surge_prior', 'driver_min_experience', 'surge_min', 'surge_k_down', 'surge_min_supply', 'surge_step', 'biz_sub_price', 'biz_trial_days', 'quote_log', 'sms_gateway', 'sms_hour_max', 'sms_day_max', 'cells_live', 'meter_live', 'eats_subs', 'eats_sub_week', 'eats_sub_month', 'eats_trial_days', 'ridecheck_on', 'eats_accept_remind_s', 'eats_accept_cancel_s'];
    for (const [k, v] of Object.entries(body)) {
      if (!allowed.includes(k)) fail(400, 'bad_setting', 'Noma’lum sozlama: ' + k);
      const zeroOk = ['fixed_price', 'free_wait_s', 'cancel_fee', 'cancel_free_s', 'hall_sub_price', 'hall_trial_days', 'laym_pct', 'laym_max_pct', 'laym_welcome', 'pass_wait_s', 'pass_wait_now_s', 'schedule_markup_pct', 'wait_per_min', 'wait_per_min_ahead', 'driver_subs', 'driver_trial_days', 'studio_sub_price', 'studio_trial_days', 'surge_on', 'surge_k', 'chain_on', 'surge_prior', 'driver_min_experience', 'surge_k_down', 'biz_sub_price', 'biz_trial_days', 'quote_log', 'sms_gateway', 'cells_live', 'meter_live', 'eats_subs', 'eats_trial_days', 'ridecheck_on'].includes(k);
      if (k === 'min_balance') {
        if (!(Number(v) <= 0)) fail(400, 'bad_setting', 'min_balance noldan oshmasin');
      } else if (!(Number(v) > 0 || (zeroOk && Number(v) === 0))) fail(400, 'bad_setting', k + ' musbat son bo‘lishi kerak');
      await db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, String(v)).run();
    }
    return json({ ok: true });
  }

  if (section === 'car-models') {
    if (m === 'POST' || m === 'PUT') {
      const b = { ...body, id: m === 'PUT' ? id : body.id };
      if (!/^[a-z0-9][a-z0-9_-]{0,29}$/.test(String(b.id || ''))) fail(400, 'bad_id', 'ID: kichik lotin harf, raqam, - yoki _');
      if (!String(b.name || '').trim()) fail(400, 'bad_name', 'Nom kerak');
      for (const k of ['start_fee', 'per_km', 'per_min_wait', 'min_fare']) if (!(int(b[k], -1) >= 0)) fail(400, 'bad_tariff', k + ' noto‘g‘ri');
      if (m === 'POST') {
        if (await db.prepare('SELECT 1 FROM car_models WHERE id = ?').bind(b.id).first()) fail(409, 'exists', 'Bu ID band');
        await db.prepare('INSERT INTO car_models (id, name, seats, image, start_fee, per_km, per_min_drive, per_min_wait, min_fare, commission_pct, sort, enabled, category, info) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(b.id, b.name.trim(), int(b.seats, 4), String(b.image ?? ''), int(b.start_fee), int(b.per_km), Math.max(0, int(b.per_min_drive, 0)), int(b.per_min_wait), int(b.min_fare), Math.min(50, int(b.commission_pct, 10)), int(b.sort, 100), flag(b.enabled), ['taxi', 'delivery', 'cargo'].includes(b.category) ? b.category : 'taxi', JSON.stringify(b.info && typeof b.info === 'object' ? b.info : {})).run();
        return json({ id: b.id }, 201);
      }
      const r = await db.prepare('UPDATE car_models SET name = ?, seats = ?, image = ?, start_fee = ?, per_km = ?, per_min_drive = ?, per_min_wait = ?, min_fare = ?, commission_pct = ?, sort = ?, enabled = ?, info = CASE WHEN ? = \'\' THEN info ELSE ? END WHERE id = ?')
        .bind(b.name.trim(), int(b.seats, 4), String(b.image ?? ''), int(b.start_fee), int(b.per_km), Math.max(0, int(b.per_min_drive, 0)), int(b.per_min_wait), int(b.min_fare), Math.min(50, int(b.commission_pct, 10)), int(b.sort, 100), flag(b.enabled), b.info && typeof b.info === 'object' ? JSON.stringify(b.info) : '', b.info && typeof b.info === 'object' ? JSON.stringify(b.info) : '', id).run();
      if (r.meta.changes !== 1) fail(404, 'not_found', 'Topilmadi');
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      // a model that has drivers or bookings is switched off, not deleted
      const used = await db.prepare('SELECT (SELECT COUNT(*) FROM drivers WHERE car_model_id = ?1) + (SELECT COUNT(*) FROM driver_classes WHERE car_model_id = ?1) + (SELECT COUNT(*) FROM bookings WHERE car_model_id = ?1) AS n').bind(id).first();
      if (used.n) { await db.prepare('UPDATE car_models SET enabled = 0 WHERE id = ?').bind(id).run(); return json({ ok: true, disabled: true }); }
      await db.prepare('DELETE FROM car_models WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
  }

  if (section === 'suggestions') {
    const cols = ['kind', 'class_id', 'icon', 'label_en', 'label_uz', 'label_ru', 'sub_en', 'sub_uz', 'sub_ru', 'tag_en', 'tag_uz', 'tag_ru'];
    if (m === 'POST' || m === 'PUT') {
      const b = { ...body, id: m === 'PUT' ? id : body.id };
      if (!/^[a-z0-9][a-z0-9_-]{0,29}$/.test(String(b.id || ''))) fail(400, 'bad_id', 'ID: kichik lotin harf, raqam, - yoki _');
      if (!['ride', 'reserve', 'courier', 'class'].includes(b.kind)) fail(400, 'bad_kind', 'kind: ride, reserve, courier yoki class');
      if (!String(b.label_en || '').trim()) fail(400, 'bad_name', 'Nom (en) kerak');
      if (b.kind === 'class' && !(await db.prepare('SELECT 1 FROM car_models WHERE id = ?').bind(String(b.class_id || '')).first())) fail(400, 'bad_car', 'Klass topilmadi');
      const vals = cols.map((k) => String(b[k] ?? '').trim());
      if (m === 'POST') {
        if (await db.prepare('SELECT 1 FROM suggestions WHERE id = ?').bind(b.id).first()) fail(409, 'exists', 'Bu ID band');
        await db.prepare('INSERT INTO suggestions (id, ' + cols.join(', ') + ', sort, enabled) VALUES (?, ' + cols.map(() => '?').join(', ') + ', ?, ?)').bind(b.id, ...vals, int(b.sort, 100), flag(b.enabled)).run();
        return json({ id: b.id }, 201);
      }
      const r = await db.prepare('UPDATE suggestions SET ' + cols.map((k) => k + ' = ?').join(', ') + ', sort = ?, enabled = ? WHERE id = ?').bind(...vals, int(b.sort, 100), flag(b.enabled), id).run();
      if (r.meta.changes !== 1) fail(404, 'not_found', 'Topilmadi');
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      await db.prepare('DELETE FROM suggestions WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
  }

  if (section === 'promos') {
    if (m === 'POST' || m === 'PUT') {
      const b = { ...body, code: m === 'PUT' ? id : body.code };
      const code = String(b.code || '').trim().toUpperCase();
      if (!/^[A-Z0-9_-]{3,30}$/.test(code)) fail(400, 'bad_code', 'Kod: 3-30 ta lotin harf, raqam, - yoki _');
      if (!int(b.pct, 0) && !int(b.amount_off, 0)) fail(400, 'bad_discount', 'Foiz yoki summa kerak');
      if (int(b.pct, 0) > 100) fail(400, 'bad_discount', 'Foiz 100 dan oshmasin');
      const v = [String(b.title ?? '').slice(0, 100), int(b.pct, 0), int(b.amount_off, 0), int(b.cap, 0), int(b.min_fare, 0), int(b.max_uses, 0), int(b.per_user, 1), int(b.starts_at, 0), int(b.ends_at, 0), flag(b.enabled)];
      if (m === 'POST') {
        if (await db.prepare('SELECT 1 FROM promos WHERE code = ?').bind(code).first()) fail(409, 'exists', 'Bu kod band');
        await db.prepare('INSERT INTO promos (code, title, pct, amount_off, cap, min_fare, max_uses, per_user, starts_at, ends_at, enabled) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(code, ...v).run();
        return json({ code }, 201);
      }
      const r = await db.prepare('UPDATE promos SET title = ?, pct = ?, amount_off = ?, cap = ?, min_fare = ?, max_uses = ?, per_user = ?, starts_at = ?, ends_at = ?, enabled = ? WHERE code = ?').bind(...v, code).run();
      if (r.meta.changes !== 1) fail(404, 'not_found', 'Topilmadi');
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      await db.prepare('DELETE FROM promos WHERE code = ?').bind(String(id).toUpperCase()).run();
      return json({ ok: true });
    }
  }

  // a message to everyone, or to one number
  if (section === 'inbox' && m === 'POST') {
    const title = String(body.title ?? '').trim();
    if (!title) fail(400, 'empty', 'Sarlavha kerak');
    if (body.phone) {
      const u = await db.prepare('SELECT id FROM users WHERE phone = ?').bind(normPhone(body.phone)).first();
      if (!u) fail(404, 'not_found', 'Foydalanuvchi topilmadi');
      await notify(db, u.id, 'info', title, body.body ?? '');
      return json({ sent: 1 });
    }
    const r = await db.prepare("INSERT INTO inbox (user_id, kind, title, body, created_at) SELECT id, 'info', ?, ?, ? FROM users WHERE blocked = 0 AND id NOT IN (SELECT user_id FROM drivers)").bind(title.slice(0, 120), String(body.body ?? '').slice(0, 500), now()).run();
    return json({ sent: r.meta.changes });
  }

  // an answer to a lost-item request: it reaches the passenger's inbox
  if (section === 'lost-items' && m === 'PUT') {
    const l = await db.prepare('SELECT * FROM lost_items WHERE id = ?').bind(id).first();
    if (!l) fail(404, 'not_found', 'Topilmadi');
    const status = ['open', 'found', 'closed'].includes(body.status) ? body.status : l.status;
    const reply = body.reply === undefined ? l.reply : String(body.reply).slice(0, 500);
    await db.prepare('UPDATE lost_items SET status = ?, reply = ?, updated_at = ? WHERE id = ?').bind(status, reply, now(), id).run();
    if (reply && reply !== l.reply) await notify(db, l.user_id, 'lost', status === 'found' ? 'Yo‘qotilgan narsangiz topildi' : 'Yo‘qotilgan narsa bo‘yicha javob', reply, l.booking_id);
    return json({ ok: true });
  }

  // a driver's balance (+ he paid in, - he was paid out) and a passenger's wallet (+ topped up)
  if (section === 'balance' && m === 'POST') {
    if (body.account === 'driver') {
      const d = await db.prepare('SELECT user_id FROM drivers WHERE user_id = ?').bind(Number(body.user_id)).first();
      if (!d) fail(404, 'not_found', 'Haydovchi topilmadi');
      // subscription days as a gift (days instead of an amount)
      if (body.days !== undefined) {
        const n = Math.round(Number(body.days));
        if (!(n >= 1 && n <= 3650)) fail(400, 'bad_amount', 'Kunlar soni noto‘g‘ri');
        return json({ sub_until: await subExtend(db, d.user_id, n) });
      }
      return json({ balance: await adminAdjust(env, 'driver', d.user_id, body.amount, body.note) });
    }
    const u = await db.prepare('SELECT id FROM users WHERE phone = ?').bind(normPhone(body.phone)).first();
    if (!u) fail(404, 'not_found', 'Foydalanuvchi topilmadi');
    // a passenger's laym (bonus), or his wallet
    if (body.account === 'laym') return json({ laym: await laymAdmin(db, u.id, body.amount, body.note) });
    // Milliy Biznes: days of the owner's subscription as a gift (amount = days), or `until` to set its end (1 ends it)
    if (body.account === 'biz') {
      if (body.until !== undefined) return json({ biz_sub_until: await bizSet(db, u.id, Number(body.until)) });
      const d = Math.round(Number(body.amount));
      if (!(d >= 1 && d <= 3650)) fail(400, 'bad_amount', 'Kunlar soni noto‘g‘ri');
      return json({ biz_sub_until: await bizExtend(db, u.id, d) });
    }
    // Milliy Pass days as a gift (amount = days)
    if (body.account === 'pass') {
      const d = Math.round(Number(body.amount));
      if (!(d >= 1 && d <= 3650)) fail(400, 'bad_amount', 'Kunlar soni noto‘g‘ri');
      return json({ pass_until: await passExtend(db, u.id, d) });
    }
    return json({ balance: await adminAdjust(env, 'passenger', u.id, body.amount, body.note) });
  }

  // vendors that pay to be listed (wedding halls, pharmacies): their data, subscription, taken days; and the answers to hall bookings
  if (section === 'vendors') {
    if (m === 'POST') return json(await adminSaveVendor(db, null, body), 201);
    if (m === 'PUT') return json(await adminSaveVendor(db, Number(id), body));
    if (m === 'DELETE') {
      const used = await db.prepare('SELECT COUNT(*) AS n FROM hall_bookings WHERE vendor_id = ?').bind(Number(id)).first();
      if (used.n) { await db.prepare('UPDATE vendors SET enabled = 0 WHERE id = ?').bind(Number(id)).run(); return json({ ok: true, disabled: true }); }
      await db.prepare('DELETE FROM vendors WHERE id = ?').bind(Number(id)).run();
      return json({ ok: true });
    }
  }
  // a hall's or a studio's check (Milliy Biznes): approved = customers see it; rejected = the owner is told why (a push)
  if (section === 'vendor-review' && m === 'PUT') {
    const review = body.review === 'approved' ? 'approved' : body.review === 'rejected' ? 'rejected' : fail(400, 'bad_review', 'Qaror noto‘g‘ri');
    const note = String(body.note ?? '').trim().slice(0, 300);
    if (review === 'rejected' && note.length < 3) fail(400, 'need_note', 'Qaytarish sababini yozing');
    const v = await db.prepare('SELECT id, name, owner_id FROM vendors WHERE id = ?').bind(Number(id)).first();
    if (!v) fail(404, 'not_found', 'Topilmadi');
    await db.prepare('UPDATE vendors SET review = ?, review_note = ? WHERE id = ?').bind(review, review === 'rejected' ? note : '', v.id).run();
    if (v.owner_id) push(v.owner_id, 'biznes', review === 'approved' ? 'Tasdiqlandi: ' + v.name : 'Qaytarildi: ' + v.name, review === 'approved' ? 'Endi mijozlar uni ko‘radi' : note, { type: 'vendor_review', vendor_id: v.id });
    return json({ ok: true });
  }
  if (section === 'vendor-busy' && m === 'POST') return json(await adminBusy(db, Number(body.vendor_id), body.days, body.on !== false));
  if (section === 'hall-bookings' && m === 'PUT') return json(await adminAnswer(db, Number(id), body.status));

  // one driver's or restaurant's whole card (src/admincards.js)
  if (section === 'driver-card' && m === 'GET') return json(await driverCard(db, Number(id)));
  if (section === 'restaurant-card' && m === 'GET') return json(await restaurantCard(db, Number(id)));

  if (section === 'drivers') {
    if (m === 'POST') {
      const phone = normPhone(body.phone);
      if (!phone) fail(400, 'bad_phone', 'Telefon raqami noto‘g‘ri');
      if (!String(body.plate || '').trim()) fail(400, 'bad_plate', 'Davlat raqami kerak');
      if (!(await db.prepare('SELECT 1 FROM car_models WHERE id = ?').bind(String(body.car_model_id)).first())) fail(400, 'bad_car', 'Mashina modeli topilmadi');
      await db.prepare('INSERT INTO users (phone, name, created_at) VALUES (?, ?, ?) ON CONFLICT(phone) DO UPDATE SET name = CASE WHEN excluded.name != \'\' THEN excluded.name ELSE users.name END').bind(phone, String(body.name ?? '').slice(0, 80), now()).run();
      const u = await db.prepare('SELECT id FROM users WHERE phone = ?').bind(phone).first();
      if (await db.prepare('SELECT 1 FROM drivers WHERE user_id = ?').bind(u.id).first()) fail(409, 'exists', 'Bu raqam allaqachon haydovchi');
      const verified = flag(body.verified ?? 0);
      await db.prepare('INSERT INTO drivers (user_id, car_model_id, plate, color, verified, documents, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(u.id, body.car_model_id, String(body.plate).trim().toUpperCase().slice(0, 20), String(body.color ?? '').slice(0, 30), verified, JSON.stringify(defaultDocuments(!!verified)), now()).run();
      await adminSetClass(db, u.id, body.car_model_id, String(body.plate).trim().toUpperCase().slice(0, 20), String(body.color ?? '').slice(0, 30), !!verified);
      if (verified) await subTrial(db, u.id);
      return json({ user_id: u.id }, 201);
    }
    if (m === 'PUT') {
      const d = await db.prepare('SELECT * FROM drivers WHERE user_id = ?').bind(id).first();
      if (!d) fail(404, 'not_found', 'Haydovchi topilmadi');
      const b = { ...d, ...body };
      if (!(await db.prepare('SELECT 1 FROM car_models WHERE id = ?').bind(String(b.car_model_id)).first())) fail(400, 'bad_car', 'Mashina modeli topilmadi');
      const blocked = body.blocked === undefined ? d.blocked : flag(body.blocked);
      const verified = body.verified === undefined ? d.verified : flag(body.verified);
      // a blocked or unverified driver is taken offline (unless he is on a trip)
      await db.prepare("UPDATE drivers SET car_model_id = ?, plate = ?, color = ?, verified = ?, blocked = ?, status = CASE WHEN (? = 1 OR ? = 0) AND status = 'online' THEN 'offline' ELSE status END WHERE user_id = ?")
        .bind(b.car_model_id, String(b.plate).trim().toUpperCase(), String(b.color ?? ''), verified, blocked, blocked, verified, id).run();
      // the class he has now is his (approved when verified); verifying him approves what he applied for
      if (d.status === 'online' && (blocked || !verified)) carGone(env, d);
      await adminSetClass(db, id, b.car_model_id, String(b.plate).trim().toUpperCase(), String(b.color ?? ''), !!verified);
      if (verified && !d.verified) await db.prepare("UPDATE driver_classes SET status = 'approved', updated_at = ? WHERE user_id = ? AND status = 'pending'").bind(now(), id).run();
      if (!verified && d.verified) await db.prepare("UPDATE driver_classes SET status = 'pending', updated_at = ? WHERE user_id = ? AND status = 'approved'").bind(now(), id).run();
      await settleKinds(db, id);
      // just verified: the free days of the subscription start now
      if (verified && !d.verified) await subTrial(db, id);
      if (Array.isArray(body.documents)) {
        const docs = body.documents.slice(0, 12).map((x) => ({ label: String(x.label ?? '').slice(0, 60), ok: !!x.ok, detail: String(x.detail ?? '').slice(0, 80), optional: !!x.optional }));
        await db.prepare('UPDATE drivers SET documents = ? WHERE user_id = ?').bind(JSON.stringify(docs), id).run();
      }
      if (body.name !== undefined) await db.prepare('UPDATE users SET name = ? WHERE id = ?').bind(String(body.name).slice(0, 80), id).run();
      return json({ ok: true });
    }
  }

  // the drivers' applications (migration 0036): the list, one photo (GET doc/<user id>/<part>), and the answer
  if (section === 'applications' && m === 'GET') return json(await adminApplications(db));
  if (section === 'doc' && m === 'GET') return adminDoc(env, Number(id), decodeURIComponent(url.pathname.split('/')[5] || ''));
  if (section === 'application' && m === 'PUT') return json(await adminAnswerApplication(db, Number(id), body));
  // the drivers' applications for their kinds: PUT /admin/api/driver-kinds/<user id> {kind, status, note}
  if (section === 'driver-kinds' && m === 'PUT') {
    await adminKind(db, Number(id), String(body.kind ?? ''), body.status, body.note);
    return json({ ok: true });
  }

  if (section === 'reports' && m === 'PUT') {
    const r = await db.prepare('UPDATE reports SET status = ? WHERE id = ?').bind(body.status === 'new' ? 'new' : 'done', id).run();
    if (r.meta.changes !== 1) fail(404, 'not_found', 'Murojaat topilmadi');
    return json({ ok: true });
  }

  if (section === 'users' && m === 'PUT') {
    const r = await db.prepare('UPDATE users SET blocked = ? WHERE id = ?').bind(flag(body.blocked), id).run();
    if (r.meta.changes !== 1) fail(404, 'not_found', 'Foydalanuvchi topilmadi');
    return json({ ok: true });
  }

  if (section === 'bookings' && m === 'GET') {
    const status = url.searchParams.get('status');
    const limit = Math.min(200, int(url.searchParams.get('limit'), 50));
    const { results } = await db.prepare(
      `SELECT b.id, b.status, b.car_model_id, b.est_fare, b.final_fare, b.commission, b.created_at, b.finished_at, b.cancelled_by, b.from_text, b.to_text, p.phone AS passenger, d.phone AS driver
       FROM bookings b JOIN users p ON p.id = b.passenger_id LEFT JOIN users d ON d.id = b.driver_id
       WHERE (?1 IS NULL OR b.status = ?1) ORDER BY b.id DESC LIMIT ?2`).bind(status, limit).all();
    return json({ bookings: results });
  }

  // ---- for the Milliy Admin console in the passenger app (milliy-app/mobile/src/features/admin/live.ts)

  // the riders: who rides, most finished trips first
  if (section === 'riders' && m === 'GET') {
    const { results } = await db.prepare(`SELECT u.id, u.phone, u.name, u.wallet, u.blocked, COUNT(b.id) AS trips,
        SUM(b.status = 'COMPLETED') AS done, AVG(b.passenger_rating) AS rating, MAX(b.created_at) AS last_at
      FROM users u JOIN bookings b ON b.passenger_id = u.id GROUP BY u.id ORDER BY done DESC, trips DESC LIMIT 100`).all();
    return json({ riders: results });
  }

  // each driver's finished trips, today's net and the acceptance of the last 7 days (as GET /v1/driver/earnings counts them)
  if (section === 'driver-stats' && m === 'GET') {
    const TZ = 5 * 3600;
    const today = Math.floor((now() + TZ) / 86400) * 86400 - TZ, week = today - 6 * 86400;
    const [trips, offers] = await Promise.all([
      db.prepare(`SELECT driver_id AS id, COUNT(*) AS trips, COALESCE(SUM(CASE WHEN finished_at >= ? THEN final_fare - COALESCE(commission, 0) END), 0) AS today
        FROM bookings WHERE status = 'COMPLETED' AND driver_id IS NOT NULL GROUP BY driver_id`).bind(today).all(),
      db.prepare(`SELECT note AS id, SUM(status = 'OFFERED') AS offered, SUM(status = 'ACCEPTED') AS accepted
        FROM booking_events WHERE status IN ('OFFERED', 'ACCEPTED') AND at >= ? GROUP BY note`).bind(week).all(),
    ]);
    const out = {};
    for (const r of trips.results) out[r.id] = { trips: r.trips, today: r.today, acceptance_pct: null };
    for (const r of offers.results) {
      const o = (out[r.id] ??= { trips: 0, today: 0, acceptance_pct: null });
      o.acceptance_pct = r.offered ? Math.min(100, Math.round((r.accepted / r.offered) * 100)) : null;
    }
    return json({ stats: out });
  }

  // a booking that has not started is cancelled by the platform; a trip that has started is the driver's to end
  if (section === 'booking-cancel' && m === 'POST') {
    const b = await db.prepare('SELECT * FROM bookings WHERE id = ?').bind(Number(id)).first();
    if (!b) fail(404, 'not_found', 'Buyurtma topilmadi');
    if (b.status === 'IN_PROGRESS') fail(409, 'started', 'Safar boshlangan: uni haydovchi yakunlaydi');
    if (!(await cancelBooking(db, b, 'system', null, 'admin'))) fail(409, 'cannot_cancel', 'Bu buyurtmani endi bekor qilib bo‘lmaydi');
    await notify(db, b.passenger_id, 'ride', 'Buyurtma bekor qilindi', 'Milliy operatori buyurtmani bekor qildi', b.id);
    return json({ ok: true });
  }

  // the fare of a finished trip back to the passenger's Milliy wallet, once
  if (section === 'booking-refund' && m === 'POST') {
    const b = await db.prepare('SELECT * FROM bookings WHERE id = ?').bind(Number(id)).first();
    if (!b) fail(404, 'not_found', 'Buyurtma topilmadi');
    if (b.status !== 'COMPLETED') fail(409, 'not_completed', 'Faqat yakunlangan safar qaytariladi');
    const amount = Math.round(b.final_fare ?? 0);
    if (!(amount > 0)) fail(409, 'no_fare', 'Safarning narxi yo‘q');
    if (await db.prepare("SELECT 1 FROM ledger WHERE account = 'passenger' AND kind = 'refund' AND booking_id = ?").bind(b.id).first()) fail(409, 'refunded', 'Bu safar allaqachon qaytarilgan');
    await addLedger(db, 'passenger', b.passenger_id, amount, 'refund', b.id, 'Safar qaytarildi');
    await notify(db, b.passenger_id, 'ride', 'Pul qaytarildi', amount + ' so‘m hamyoningizga qaytdi', b.id);
    return json({ ok: true, amount });
  }

  fail(404, 'not_found', 'Topilmadi');
}

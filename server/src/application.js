// The driver's application (migration 0036), as Yandex Pro asks it: the name as in the passport, the date the licence was given, the car
// once (make, model, year, plate, colour) for every kind he wants, and photos of his documents. The photos go to R2 (binding DOCS) and
// are never public: GET /admin/api/doc/<user>/<part> is the only way to see one. The driver never picks a class: the admin sets the
// class of each kind when approving. An approved driver who changes his car keeps working with what was approved until the admin
// answers the new application.
import { fail, loadSettings, now } from './lib.js';
import { KINDS, settle } from './driverkinds.js';
import { push } from './push.js';
import { live } from './live.js';

const str = (v, n) => String(v ?? '').trim().slice(0, n);

/** The photos asked for: `group` puts the two sides of one document together in the app; `optional` ones do not hold the application. */
export const DOC_PARTS = [
  { part: 'passport_1', group: 'passport', label: 'Pasport: rasmli sahifa', optional: false },
  { part: 'passport_2', group: 'passport', label: 'Pasport: propiska (ID karta: orqa tomoni)', optional: false },
  { part: 'license_1', group: 'license', label: 'Haydovchilik guvohnomasi: old tomoni', optional: false },
  { part: 'license_2', group: 'license', label: 'Haydovchilik guvohnomasi: orqa tomoni', optional: false },
  { part: 'techpass_1', group: 'techpass', label: 'Texnik pasport: old tomoni', optional: false },
  { part: 'techpass_2', group: 'techpass', label: 'Texnik pasport: orqa tomoni', optional: false },
  { part: 'car_front', group: 'car', label: 'Mashina: oldidan', optional: false },
  { part: 'car_back', group: 'car', label: 'Mashina: orqasidan', optional: false },
  { part: 'car_left', group: 'car', label: 'Mashina: chap tomoni', optional: false },
  { part: 'car_right', group: 'car', label: 'Mashina: o‘ng tomoni', optional: false },
  { part: 'selfie', group: 'selfie', label: 'Selfi: guvohnomani qo‘lda ushlab', optional: false },
  { part: 'osago', group: 'osago', label: 'Sug‘urta (OSAGO)', optional: true },
  { part: 'inspection', group: 'inspection', label: 'Mashina ko‘rigi', optional: true },
];
const PART = new Map(DOC_PARTS.map((d) => [d.part, d]));
const MAX_DOC = 3 * 1024 * 1024;

/** An Uzbek plate: "01 A 123 AA" (a person's car) or "01 123 AAA" (a company's); spaces and case do not matter. */
export const plateOk = (p) => /^\d{2}[A-Z]\d{3}[A-Z]{2}$/.test(p) || /^\d{2}\d{3}[A-Z]{3}$/.test(p);
const plateNorm = (p) => str(p, 20).toUpperCase().replace(/[\s-]/g, '');

/** Full years from a "YYYY-MM-DD" date to now (null when it is not a real date in the past). */
export function yearsSince(date, t = now()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date ?? ''));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1 || d.getTime() / 1000 > t) return null;
  const n = new Date(t * 1000);
  let y = n.getUTCFullYear() - d.getUTCFullYear();
  if (n.getUTCMonth() < d.getUTCMonth() || (n.getUTCMonth() === d.getUTCMonth() && n.getUTCDate() < d.getUTCDate())) y--;
  return y;
}

const kindsOf = (s) => String(s || '').split(',').filter((k) => KINDS.includes(k));

/** What the driver's app shows: the form as filled in, each photo's state, the kinds with their answers, and what is still missing. */
export async function applicationView(env, driver) {
  const db = env.DB;
  const d = await db.prepare('SELECT * FROM drivers WHERE user_id = ?').bind(driver.user_id).first();
  const [{ results: docs }, { results: rows }, s] = await Promise.all([
    db.prepare('SELECT part, status, note, updated_at FROM driver_docs WHERE user_id = ?').bind(driver.user_id).all(),
    db.prepare('SELECT dc.kind, dc.status, dc.note, m.name AS car_name FROM driver_classes dc LEFT JOIN car_models m ON m.id = dc.car_model_id WHERE dc.user_id = ?').bind(driver.user_id).all(),
    loadSettings(db),
  ]);
  const byPart = new Map(docs.map((x) => [x.part, x]));
  const years = yearsSince(d.license_date);
  const view = {
    status: d.app_status,
    note: d.app_note,
    sent_at: d.app_sent_at,
    full_name: d.full_name,
    license_date: d.license_date,
    experience_years: years,
    car: { make: d.car_make, model: d.car_model, year: d.car_year, plate: d.car_plate, color: d.car_color },
    want_kinds: kindsOf(d.want_kinds),
    // the class is the admin's answer: shown once a kind is approved
    kinds: rows.map((r) => ({ kind: r.kind, status: r.status, note: r.note, car: r.status === 'approved' ? r.car_name : null })),
    requirements: { min_experience: s.driver_min_experience },
    docs: DOC_PARTS.map((p) => {
      const x = byPart.get(p.part);
      return { ...p, sent: !!x, status: x?.status ?? null, note: x?.note ?? '', updated_at: x?.updated_at ?? null };
    }),
  };
  view.missing = missingOf(view, s);
  return view;
}

/** What still keeps the application from being sent: a list of short reasons (empty when it can go). */
function missingOf(v, s) {
  const out = [];
  if (!/\S+\s+\S+/.test(v.full_name)) out.push('full_name');
  if (v.experience_years == null) out.push('license_date');
  else if (v.experience_years < s.driver_min_experience) out.push('experience');
  const c = v.car;
  if (!c.make || !c.model || !c.year || !plateOk(c.plate) || !c.color) out.push('car');
  if (!v.want_kinds.length) out.push('kinds');
  for (const x of v.docs) if (!x.optional && (!x.sent || x.status === 'rejected')) out.push('doc:' + x.part);
  return out;
}

/** The form, saved as the driver fills it in (any part of it); not while the admin is looking at it. */
export async function applicationSave(env, driver, body) {
  const db = env.DB;
  const d = await db.prepare('SELECT * FROM drivers WHERE user_id = ?').bind(driver.user_id).first();
  if (d.app_status === 'sent') fail(409, 'in_review', 'Ariza ko‘rib chiqilmoqda: javobni kuting');
  const f = {
    full_name: body.full_name === undefined ? d.full_name : str(body.full_name, 100).replace(/\s+/g, ' '),
    license_date: body.license_date === undefined ? d.license_date : str(body.license_date, 10),
    car_make: d.car_make, car_model: d.car_model, car_year: d.car_year, car_plate: d.car_plate, car_color: d.car_color,
    want_kinds: body.kinds === undefined ? d.want_kinds : [...new Set((Array.isArray(body.kinds) ? body.kinds : []).filter((k) => KINDS.includes(k)))].join(','),
  };
  if (body.license_date !== undefined && f.license_date && yearsSince(f.license_date) == null) fail(400, 'bad_date', 'Guvohnoma berilgan sanani to‘g‘ri kiriting');
  if (body.car && typeof body.car === 'object') {
    const c = body.car;
    if (c.make !== undefined) f.car_make = str(c.make, 40);
    if (c.model !== undefined) f.car_model = str(c.model, 40);
    if (c.color !== undefined) f.car_color = str(c.color, 30);
    if (c.year !== undefined) {
      const y = Number(c.year);
      const top = new Date().getUTCFullYear() + 1;
      if (c.year !== null && c.year !== '' && !(Number.isInteger(y) && y >= 1980 && y <= top)) fail(400, 'bad_year', 'Mashina yilini to‘g‘ri kiriting');
      f.car_year = c.year === null || c.year === '' ? null : y;
    }
    if (c.plate !== undefined) {
      f.car_plate = plateNorm(c.plate);
      if (f.car_plate && !plateOk(f.car_plate)) fail(400, 'bad_plate', 'Davlat raqami: 01 A 123 AA yoki 01 123 AAA');
    }
  }
  // an approved driver's change is a new application (what was approved keeps working until the admin answers)
  const status = d.app_status === 'approved' || d.app_status === 'rejected' ? 'draft' : d.app_status;
  await db.prepare(`UPDATE drivers SET full_name = ?, license_date = ?, car_make = ?, car_model = ?, car_year = ?, car_plate = ?, car_color = ?, want_kinds = ?,
      app_status = ?, experience_years = ? WHERE user_id = ?`)
    .bind(f.full_name, f.license_date, f.car_make, f.car_model, f.car_year, f.car_plate, f.car_color, f.want_kinds, status, yearsSince(f.license_date), driver.user_id).run();
  return applicationView(env, driver);
}

/** A photo of a document (the request body is the picture), kept in R2; it replaces the one before and waits for the admin. */
export async function docPut(env, driver, part, req) {
  if (!PART.has(part)) fail(400, 'bad_part', 'Hujjat turi noto‘g‘ri');
  if (!env.DOCS) fail(503, 'no_storage', 'Hujjatlar ombori sozlanmagan');
  const db = env.DB;
  const d = await db.prepare('SELECT app_status FROM drivers WHERE user_id = ?').bind(driver.user_id).first();
  if (d.app_status === 'sent') fail(409, 'in_review', 'Ariza ko‘rib chiqilmoqda: javobni kuting');
  const mime = (req.headers.get('Content-Type') || '').split(';')[0].trim();
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) fail(400, 'bad_type', 'Rasm jpeg, png yoki webp bo‘lsin');
  const buf = await req.arrayBuffer();
  if (buf.byteLength < 1000) fail(400, 'empty', 'Rasm bo‘sh');
  if (buf.byteLength > MAX_DOC) fail(413, 'too_big', 'Rasm 3 MB dan kichik bo‘lsin');
  const t = now();
  const key = `docs/${driver.user_id}/${part}/${t}-${crypto.randomUUID().slice(0, 8)}`;
  await env.DOCS.put(key, buf, { httpMetadata: { contentType: mime } });
  const old = await db.prepare('SELECT r2_key FROM driver_docs WHERE user_id = ? AND part = ?').bind(driver.user_id, part).first();
  await db.prepare(`INSERT INTO driver_docs (user_id, part, r2_key, mime, size, status, note, updated_at) VALUES (?, ?, ?, ?, ?, 'sent', '', ?)
    ON CONFLICT(user_id, part) DO UPDATE SET r2_key = excluded.r2_key, mime = excluded.mime, size = excluded.size, status = 'sent', note = '', updated_at = excluded.updated_at`)
    .bind(driver.user_id, part, key, mime, buf.byteLength, t).run();
  if (old && old.r2_key !== key) await env.DOCS.delete(old.r2_key).catch(() => {});
  // a new photo after an approval or a rejection: the application is open again
  await db.prepare("UPDATE drivers SET app_status = 'draft' WHERE user_id = ? AND app_status IN ('approved', 'rejected')").bind(driver.user_id).run();
  return applicationView(env, driver);
}

/** The driver sends the application: everything needed must be there. Each kind he wants waits for the admin. */
export async function applicationSubmit(env, driver) {
  const db = env.DB;
  const v = await applicationView(env, driver);
  if (v.status === 'sent') fail(409, 'in_review', 'Ariza ko‘rib chiqilmoqda: javobni kuting');
  if (v.missing.length) fail(400, 'incomplete', 'Arizada yetishmayotgan narsalar bor', { missing: v.missing });
  const t = now();
  await db.prepare("UPDATE drivers SET app_status = 'sent', app_note = '', app_sent_at = ? WHERE user_id = ?").bind(t, driver.user_id).run();
  // a kind not there yet (or turned down before) waits; an approved one keeps working until the admin answers
  for (const k of v.want_kinds) {
    await db.prepare(`INSERT INTO driver_classes (user_id, kind, car_model_id, plate, color, status, note, created_at, updated_at) VALUES (?, ?, '', ?, ?, 'pending', '', ?, ?)
      ON CONFLICT(user_id, kind) DO UPDATE SET status = CASE WHEN status = 'approved' THEN 'approved' ELSE 'pending' END, note = '', updated_at = excluded.updated_at`)
      .bind(driver.user_id, k, v.car.plate, v.car.color, t, t).run();
  }
  return applicationView(env, driver);
}

// ---------------------------------------------------------------- the admin

/** The applications for the admin: the ones waiting first, each with its photos' states (the photos themselves by GET doc). */
export async function adminApplications(db) {
  const { results } = await db.prepare(
    `SELECT d.user_id, u.phone, u.name, d.full_name, d.license_date, d.car_make, d.car_model, d.car_year, d.car_plate, d.car_color, d.want_kinds,
       d.app_status, d.app_note, d.app_sent_at, d.verified FROM drivers d JOIN users u ON u.id = d.user_id
     WHERE d.app_status != 'draft' OR EXISTS (SELECT 1 FROM driver_docs x WHERE x.user_id = d.user_id)
     ORDER BY (d.app_status = 'sent') DESC, d.app_sent_at DESC LIMIT 100`).all();
  const out = [];
  for (const r of results) {
    const [{ results: docs }, { results: kinds }] = await Promise.all([
      db.prepare('SELECT part, status, note, updated_at FROM driver_docs WHERE user_id = ?').bind(r.user_id).all(),
      db.prepare('SELECT kind, car_model_id, status, note FROM driver_classes WHERE user_id = ?').bind(r.user_id).all(),
    ]);
    out.push({ ...r, experience_years: yearsSince(r.license_date), want_kinds: kindsOf(r.want_kinds), docs, kinds });
  }
  return { applications: out, parts: DOC_PARTS };
}

/** One photo, for the admin only (the caller has checked the admin password). */
export async function adminDoc(env, userId, part) {
  if (!env.DOCS) fail(503, 'no_storage', 'Hujjatlar ombori sozlanmagan');
  const r = await env.DB.prepare('SELECT r2_key, mime FROM driver_docs WHERE user_id = ? AND part = ?').bind(userId, part).first();
  if (!r) fail(404, 'not_found', 'Rasm yo‘q');
  const obj = await env.DOCS.get(r.r2_key);
  if (!obj) fail(404, 'not_found', 'Rasm yo‘q');
  return new Response(obj.body, { headers: { 'Content-Type': r.mime, 'Cache-Control': 'private, no-store' } });
}

/**
 * The admin's answer: {docs: {part: {status: ok|rejected, note}}, kinds: {taxi: {status, car_model_id, note}}, decision: approved|rejected,
 * note}. Approving a kind needs its class (of that kind). Approving the application needs every needed photo ok and one kind approved;
 * sending it back needs a reason. The driver gets a push either way.
 */
export async function adminAnswerApplication(db, userId, body) {
  const d = await db.prepare('SELECT * FROM drivers WHERE user_id = ?').bind(userId).first();
  if (!d) fail(404, 'not_found', 'Haydovchi topilmadi');
  const t = now();
  for (const [part, a] of Object.entries(body.docs || {})) {
    if (!PART.has(part) || !['ok', 'rejected', 'sent'].includes(a?.status)) fail(400, 'bad_doc', 'Hujjat javobi noto‘g‘ri: ' + part);
    await db.prepare('UPDATE driver_docs SET status = ?, note = ? WHERE user_id = ? AND part = ?').bind(a.status, str(a.note, 200), userId, part).run();
  }
  for (const [kind, a] of Object.entries(body.kinds || {})) {
    if (!KINDS.includes(kind) || !['approved', 'rejected', 'pending'].includes(a?.status)) fail(400, 'bad_kind', 'Ish turi javobi noto‘g‘ri: ' + kind);
    let model = '';
    if (a.status === 'approved') {
      const m = await db.prepare('SELECT id, category FROM car_models WHERE id = ? AND enabled = 1').bind(String(a.car_model_id ?? '')).first();
      if (!m || (m.category || 'taxi') !== kind) fail(400, 'bad_car', 'Bu ish turi uchun klassni tanlang: ' + kind);
      model = m.id;
    }
    await db.prepare(`INSERT INTO driver_classes (user_id, kind, car_model_id, plate, color, status, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, kind) DO UPDATE SET car_model_id = CASE WHEN excluded.status = 'approved' THEN excluded.car_model_id ELSE car_model_id END,
        plate = excluded.plate, color = excluded.color, status = excluded.status, note = excluded.note, updated_at = excluded.updated_at`)
      .bind(userId, kind, model, d.car_plate, d.car_color, a.status, str(a.note, 200), t, t).run();
  }
  if (body.decision === 'approved') {
    const { results: docs } = await db.prepare('SELECT part, status FROM driver_docs WHERE user_id = ?').bind(userId).all();
    const ok = new Set(docs.filter((x) => x.status === 'ok').map((x) => x.part));
    const notOk = DOC_PARTS.filter((p) => !p.optional && !ok.has(p.part)).map((p) => p.part);
    if (notOk.length) fail(400, 'docs_not_ok', 'Hamma kerakli hujjatlarni “to‘g‘ri” deb belgilang', { parts: notOk });
    const one = await db.prepare("SELECT 1 FROM driver_classes WHERE user_id = ? AND status = 'approved'").bind(userId).first();
    if (!one) fail(400, 'no_kind', 'Kamida bitta ish turini klassi bilan tasdiqlang');
    await db.prepare("UPDATE drivers SET app_status = 'approved', app_note = '' WHERE user_id = ?").bind(userId).run();
  } else if (body.decision === 'rejected') {
    const note = str(body.note, 300);
    if (!note) fail(400, 'no_note', 'Rad etish sababini yozing');
    await db.prepare("UPDATE drivers SET app_status = 'rejected', app_note = ? WHERE user_id = ?").bind(note, userId).run();
  } else if (body.decision !== undefined) fail(400, 'bad_decision', 'Qaror noto‘g‘ri');
  await settle(db, userId);
  live([userId], { t: 'me' });
  if (body.decision === 'approved') push(userId, 'driver', 'Arizangiz tasdiqlandi', 'Endi buyurtma olishingiz mumkin', { type: 'application', status: 'approved' });
  if (body.decision === 'rejected') push(userId, 'driver', 'Arizangiz qaytarildi', str(body.note, 150), { type: 'application', status: 'rejected' });
  return { ok: true };
}

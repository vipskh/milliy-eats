// The kinds a driver works in (a taxi, deliveries, cargo): each its own class, plate and colour, applied for in the app and approved by the
// admin on its own (driver_classes). A driver is "verified" while at least one kind is approved; offers go by the approved classes.
// drivers.car_model_id / plate / color keep the first approved one (what the older screens show).
import { fail, loadSettings, now } from './lib.js';
import { subTrial } from './driversub.js';
import { push } from './push.js';
import { live } from './live.js';

export const KINDS = ['taxi', 'delivery', 'cargo'];
const str = (v, n) => String(v ?? '').trim().slice(0, n);

/** The driver's kinds and, for the forms, the classes of each kind. */
export async function kindsView(env, driver) {
  const db = env.DB;
  const [{ results: rows }, { results: models }] = await Promise.all([
    db.prepare('SELECT dc.*, m.name AS car_name FROM driver_classes dc LEFT JOIN car_models m ON m.id = dc.car_model_id WHERE dc.user_id = ? ORDER BY dc.created_at').bind(driver.user_id).all(),
    db.prepare("SELECT id, name, category FROM car_models WHERE enabled = 1 ORDER BY sort, name").all(),
  ]);
  const s = await loadSettings(db);
  return {
    // what the application asks of him: the years he has driven (Yandex Pro: 3+), and what he gave before
    experience_years: driver.experience_years ?? null,
    requirements: { min_experience: s.driver_min_experience },
    // on: an approved kind he takes orders in now (he can switch one off for a while on his home screen)
    kinds: rows.map((r) => ({ kind: r.kind, car_model_id: r.car_model_id, car: r.car_name ?? r.car_model_id, plate: r.plate, color: r.color, status: r.status, note: r.note, on: r.status === 'approved' && !r.off })),
    classes: KINDS.map((k) => ({ kind: k, models: models.filter((m) => (m.category || 'taxi') === k).map((m) => ({ id: m.id, name: m.name })) })),
  };
}

/** An application for a kind (or a new one for a kind already there: it waits for the admin again). */
export async function applyKind(env, driver, body) {
  const db = env.DB;
  // the years of driving: asked with the application, kept for the driver, and at least what the service asks for
  const years = body.experience_years === undefined || body.experience_years === '' ? driver.experience_years : Number(body.experience_years);
  if (!Number.isInteger(years) || years < 0 || years > 60) fail(400, 'bad_experience', 'Haydovchilik stajini yillarda yozing');
  const min = (await loadSettings(db)).driver_min_experience;
  if (years < min) fail(400, 'low_experience', `Haydovchilik staji kamida ${min} yil bo‘lishi kerak`);
  const kind = KINDS.includes(body.kind) ? body.kind : fail(400, 'bad_kind', 'Ish turi noto‘g‘ri');
  const m = await db.prepare('SELECT id, category FROM car_models WHERE id = ? AND enabled = 1').bind(String(body.car_model_id ?? '')).first();
  if (!m || (m.category || 'taxi') !== kind) fail(400, 'bad_car', 'Bu ish turi uchun klassni tanlang');
  const plate = str(body.plate, 20).toUpperCase();
  if (plate.length < 4) fail(400, 'bad_plate', 'Davlat raqamini yozing');
  const t = now();
  await db.prepare('UPDATE drivers SET experience_years = ? WHERE user_id = ?').bind(years, driver.user_id).run();
  await db.prepare(`INSERT INTO driver_classes (user_id, kind, car_model_id, plate, color, status, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'pending', '', ?, ?)
    ON CONFLICT(user_id, kind) DO UPDATE SET car_model_id = excluded.car_model_id, plate = excluded.plate, color = excluded.color, status = 'pending', note = '', updated_at = excluded.updated_at`)
    .bind(driver.user_id, kind, m.id, plate, str(body.color, 30), t, t).run();
  await settle(db, driver.user_id);
  return kindsView(env, { ...driver, experience_years: years });
}

/** An application taken back (an approved kind is the admin's to remove). */
/**
 * An approved kind switched on or off for a while (taxi only now, couriers off). The last kind that is on cannot be switched off: to stop
 * taking orders he goes offline.
 */
export async function toggleKind(env, driver, kind, on) {
  const db = env.DB;
  const row = await db.prepare("SELECT 1 FROM driver_classes WHERE user_id = ? AND kind = ? AND status = 'approved'").bind(driver.user_id, kind).first();
  if (!row) fail(404, 'not_approved', 'Bu tur tasdiqlanmagan');
  if (!on) {
    const others = await db.prepare("SELECT COUNT(*) AS n FROM driver_classes WHERE user_id = ? AND kind != ? AND status = 'approved' AND off = 0").bind(driver.user_id, kind).first();
    if (!others.n) fail(409, 'last_kind', 'Kamida bitta ish turi yoqilgan bo‘lsin: buyurtma olmaslik uchun oflayn bo‘ling');
  }
  await db.prepare("UPDATE driver_classes SET off = ? WHERE user_id = ? AND kind = ? AND status = 'approved'").bind(on ? 0 : 1, driver.user_id, kind).run();
  return kindsView(env, driver);
}

export async function withdrawKind(env, driver, kind) {
  const r = await env.DB.prepare("DELETE FROM driver_classes WHERE user_id = ? AND kind = ? AND status != 'approved'").bind(driver.user_id, kind).run();
  if (r.meta.changes !== 1) fail(409, 'cannot', 'Bu turni olib tashlab bo‘lmaydi');
  return kindsView(env, driver);
}

/**
 * After a change: the driver is verified while one kind is approved (the free days start the first time), and drivers.car_model_id is
 * an approved class (or, before any, the latest applied one).
 */
export async function settle(db, userId) {
  const d = await db.prepare('SELECT verified, car_model_id FROM drivers WHERE user_id = ?').bind(userId).first();
  if (!d) return;
  const { results } = await db.prepare("SELECT * FROM driver_classes WHERE user_id = ? ORDER BY (status = 'approved') DESC, updated_at DESC").bind(userId).all();
  const approved = results.filter((r) => r.status === 'approved');
  // (a kind applied for in the new application has no class until the admin sets it: '')
  const main = approved.find((r) => r.car_model_id === d.car_model_id) ?? approved[0] ?? results.find((r) => r.car_model_id);
  const verified = approved.length ? 1 : 0;
  if (main) await db.prepare('UPDATE drivers SET car_model_id = ?, plate = ?, color = ?, verified = ? WHERE user_id = ?').bind(main.car_model_id, main.plate, main.color, verified, userId).run();
  else await db.prepare('UPDATE drivers SET verified = ? WHERE user_id = ?').bind(verified, userId).run();
  if (verified && !d.verified) await subTrial(db, userId);
  // a driver the admin let work without the app's application (made in the admin page): nothing for him to fill in
  if (verified) await db.prepare("UPDATE drivers SET app_status = 'approved' WHERE user_id = ? AND app_status = 'draft' AND full_name = ''").bind(userId).run();
  // an unverified driver is offline
  if (!verified) await db.prepare("UPDATE drivers SET status = 'offline' WHERE user_id = ? AND status = 'online'").bind(userId).run();
}

/** The admin answers an application. */
export async function adminKind(db, userId, kind, status, note) {
  if (!['approved', 'rejected', 'pending'].includes(status)) fail(400, 'bad_status', 'Holat noto‘g‘ri');
  if (status === 'approved') {
    const row = await db.prepare('SELECT car_model_id FROM driver_classes WHERE user_id = ? AND kind = ?').bind(userId, kind).first();
    if (row && !row.car_model_id) fail(400, 'no_class', 'Avval klassni tanlang (ariza bo‘limida)');
  }
  const r = await db.prepare('UPDATE driver_classes SET status = ?, note = ?, updated_at = ? WHERE user_id = ? AND kind = ?').bind(status, str(note, 200), now(), userId, kind).run();
  if (r.meta.changes !== 1) fail(404, 'not_found', 'Ariza topilmadi');
  await settle(db, userId);
  const name = { taxi: 'Taksi', delivery: 'Yetkazib berish', cargo: 'Yuk tashish' }[kind] || kind;
  live([userId], { t: 'me' });
  if (status === 'approved') push(userId, 'driver', 'Arizangiz tasdiqlandi', name + ': endi buyurtma olishingiz mumkin', { type: 'kind', kind });
  if (status === 'rejected') push(userId, 'driver', 'Arizangiz rad etildi', name + (note ? ': ' + String(note).slice(0, 150) : ''), { type: 'kind', kind });
}

/** The admin set a driver's class himself (or made the driver): that kind is approved (or waits, for an unverified driver). */
export async function adminSetClass(db, userId, carModelId, plate, color, approved) {
  const m = await db.prepare('SELECT category FROM car_models WHERE id = ?').bind(carModelId).first();
  const kind = (m?.category || 'taxi');
  const t = now();
  await db.prepare(`INSERT INTO driver_classes (user_id, kind, car_model_id, plate, color, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, kind) DO UPDATE SET car_model_id = excluded.car_model_id, plate = excluded.plate, color = excluded.color, status = excluded.status, updated_at = excluded.updated_at`)
    .bind(userId, kind, carModelId, plate, color, approved ? 'approved' : 'pending', t, t).run();
}

/** All applications for the admin (the waiting ones first). */
export async function adminKinds(db) {
  const { results } = await db.prepare(
    `SELECT dc.*, u.phone, u.name, m.name AS car_name FROM driver_classes dc JOIN users u ON u.id = dc.user_id LEFT JOIN car_models m ON m.id = dc.car_model_id
     ORDER BY (dc.status = 'pending') DESC, dc.updated_at DESC LIMIT 200`).all();
  return results;
}

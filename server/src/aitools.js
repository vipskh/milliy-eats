// Milliy Assistant's tools and instructions for each app (src/assistant.js asks Gemini with them). Every tool reads or changes only the
// rows of the person writing; the AI never moves money. Three apps:
//   go      the passenger (Milliy Go): rides with the price explained by the server, Eats orders, wallet, a complaint, a lost item,
//           cancelling an Eats order the restaurant has not started
//   driver  the driver, courier or cargo driver (Milliy Driver): why no orders come, the subscription, the balance, the trips
//   biznes  the owner (Milliy Biznes): restaurants, halls and studios — approved or not, seen by the customers or not, the subscriptions
import { fail, loadSettings, now } from './lib.js';
import { numberOf } from './bookings.js';
import { lostCreate } from './inbox.js';
import { orderCancel, weekdayOf, worksOn } from './eats.js';

export const APPS = ['go', 'driver', 'biznes'];

const COMMON = `Answer in the language the person writes in (Uzbek in Latin script, Russian, or English). Be short, warm and concrete: 1-4 sentences.
Money is in so'm (write like "25 000 so'm"). The emergency number in Uzbekistan is 112.
Answer only what was asked. Do not add facts nobody asked about (for example "there was no surge") and do not offer actions (a complaint,
a cancellation) the person did not ask for.
Use the tools before you answer about the person's own data; never invent numbers, prices, times, people or rules. If something is not in
the tools' answers, say you do not know it.
You cannot move money: no refunds, no compensation, no changing a price, a balance or a subscription. When the person needs that, or an
account problem, or asks for a person, or you cannot help, call handoff_to_operator with a one-line summary and say an operator will
answer here in this chat.
Do not talk about anything unrelated to Milliy.`;

export const SYSTEMS = {
  go: `You are Milliy Assistant, the support assistant of Milliy (taxi and Milliy Eats food delivery) in Uzbekistan, talking to a passenger.
${COMMON}
To explain a ride's price use get_ride_detail: it gives the server's own breakdown. Say only the parts that explain the question. If its
breakdown has "exact": false, give the totals only (the tariff changed since), without the parts. Never compute a price yourself.
file_complaint only when the passenger asks to complain about a ride or its driver, with their words. report_lost_item only when they
say they left something in a car (it goes to the driver of their last ride only; for an older ride, hand it to an operator). cancel_eats_order only when they ask to cancel an Eats order, after they confirm which one.`,
  driver: `You are Milliy Assistant, the support assistant of Milliy Driver in Uzbekistan, talking to a driver (taxi, courier or cargo).
${COMMON}
When the driver asks why no orders come, call get_my_status and name the reasons it gives ("reasons"), in plain words, with what to do.`,
  biznes: `You are Milliy Assistant, the support assistant of Milliy Biznes in Uzbekistan, talking to the owner of restaurants (Milliy Eats),
wedding halls or studios.
${COMMON}
When the owner asks why customers do not see a place or why no orders come, call get_my_business and name the reasons it gives.`,
};

const HANDOFF = { name: 'handoff_to_operator', description: 'Hand this chat to a human operator, who will answer in this chat.', parameters: { type: 'object', properties: { summary: { type: 'string', description: 'What the person needs, one line' } }, required: ['summary'] } };
const LIMIT = { limit: { type: 'integer', description: '1-10' } };
const NUMBER = { number: { type: 'string', description: 'The ride number like T1042; empty: the latest ride' } };

export const TOOLS = {
  go: [
    { name: 'get_active_ride', description: "The passenger's ride in progress now (status, driver, car, plate, from, to, price), or none.", parameters: { type: 'object', properties: {} } },
    { name: 'get_recent_rides', description: "The passenger's last rides (newest first): number, date, from, to, status, price, cancel fee.", parameters: { type: 'object', properties: LIMIT } },
    { name: 'get_ride_detail', description: "One ride of the passenger in full: the times, the waiting (free and paid minutes), the planned and the driven km and minutes, the price and the server's breakdown of it, discounts, Lime, tip, who cancelled and the fee, how it was paid.", parameters: { type: 'object', properties: NUMBER } },
    { name: 'get_eats_orders', description: "The passenger's last Milliy Eats orders: number, restaurant, status, total, date, cancel reason.", parameters: { type: 'object', properties: LIMIT } },
    { name: 'get_wallet', description: "The passenger's wallet balance, Lime balance and Milliy Pass (active until).", parameters: { type: 'object', properties: {} } },
    { name: 'get_rules', description: "Milliy's rules now: cancellation fee and its free seconds, free waiting, paid waiting per minute, fixed prices, Milliy Pass price and days.", parameters: { type: 'object', properties: {} } },
    { name: 'file_complaint', description: 'Write a complaint about one of the passenger\'s rides (its driver sees nothing; the admin and the operators do).', parameters: { type: 'object', properties: { ...NUMBER, text: { type: 'string', description: "What happened, in the passenger's words" } }, required: ['text'] } },
    { name: 'report_lost_item', description: 'The passenger left something in the car of their LAST finished ride (only that one): its driver gets a push at once; when he finds it he calls the passenger to give it back, and an operator follows it in a new chat.', parameters: { type: 'object', properties: { text: { type: 'string', description: 'What was left' } }, required: ['text'] } },
    { name: 'cancel_eats_order', description: 'Cancel one of the passenger\'s Eats orders, only while the restaurant may still let it go.', parameters: { type: 'object', properties: { number: { type: 'string', description: 'The order number like ME-1001' } }, required: ['number'] } },
    HANDOFF,
  ],
  driver: [
    { name: 'get_my_status', description: "The driver's state for getting orders: approved or not (and the application's note), blocked, the subscription, the balance against the minimum, the approved classes, online and the GPS; and 'reasons' why no orders come now.", parameters: { type: 'object', properties: {} } },
    { name: 'get_my_trips', description: "The driver's last trips: number, date, from, to, status, fare, who cancelled.", parameters: { type: 'object', properties: LIMIT } },
    { name: 'get_driver_rules', description: 'The rules for drivers now: subscription on or off and its prices (day, week, month), the free trial days, the minimum balance, the seconds to accept an offer.', parameters: { type: 'object', properties: {} } },
    HANDOFF,
  ],
  biznes: [
    { name: 'get_my_business', description: "The owner's restaurants, halls and studios: approved, waiting or sent back (with the reason), open or paused, switched off, seen by the customers or not and why; and both subscriptions (Milliy Eats for restaurants, Milliy Biznes for halls and studios).", parameters: { type: 'object', properties: {} } },
    { name: 'get_restaurant_orders', description: "The last orders of the owner's restaurants: number, restaurant, status, total, date, cancel reason.", parameters: { type: 'object', properties: LIMIT } },
    { name: 'get_business_rules', description: 'The prices now: the Milliy Eats subscription (week, month) and its trial days; the Milliy Biznes subscription for halls and studios (a month) and its trial days.', parameters: { type: 'object', properties: {} } },
    HANDOFF,
  ],
};

const day = (t) => (t ? new Date((t + 5 * 3600) * 1000).toISOString().slice(0, 16).replace('T', ' ') : null);
const idOfNumber = (n) => {
  const m = String(n ?? '').match(/(\d{4,})/);
  return m ? Number(m[1]) - 1000 : null;
};

/** One ride of the passenger with the price taken apart the way the server counted it (bookings.js settle), never by the model. */
async function rideDetail(db, user, number) {
  const id = idOfNumber(number);
  const b = id
    ? await db.prepare('SELECT * FROM bookings WHERE id = ? AND passenger_id = ?').bind(id, user.id).first()
    : await db.prepare('SELECT * FROM bookings WHERE passenger_id = ? ORDER BY id DESC LIMIT 1').bind(user.id).first();
  if (!b) return { error: 'ride not found' };
  const [model, s] = await Promise.all([db.prepare('SELECT * FROM car_models WHERE id = ?').bind(b.car_model_id).first(), loadSettings(db)]);
  const waitS = b.arrived_at ? Math.max(0, (b.started_at ?? b.finished_at ?? b.arrived_at) - b.arrived_at) : 0;
  const freeS = b.free_wait_s ?? s.free_wait_s;
  const perMin = b.wait_per_min ?? s.wait_per_min ?? model?.per_min_wait ?? 0;
  const paidWaitS = Math.max(0, waitS - freeS);
  const waitCharge = Math.round((perMin * paidWaitS) / 60);
  let breakdown = null;
  if (b.status === 'COMPLETED' && model && b.final_fare != null) {
    const surge = b.surge ?? 1;
    if (b.fare_src === 'fixed') {
      breakdown = { kind: 'fixed price agreed before the ride', fixed_price: b.est_fare, paid_waiting: waitCharge };
    } else {
      const km = (b.final_distance_m ?? 0) / 1000, min = (b.final_duration_s ?? 0) / 60;
      const start = model.start_fee, dist = Math.round(model.per_km * km), time = Math.round((model.per_min_drive ?? 0) * min);
      const base = start + dist + time;
      const minimum = base < model.min_fare;
      breakdown = {
        kind: b.fare_src === 'yandex' ? 'by the road on the map' : 'by the taximeter',
        start_fee: start,
        distance: { km: Math.round(km * 10) / 10, per_km: model.per_km, sum: dist },
        time: { minutes: Math.round(min), per_minute: model.per_min_drive ?? 0, sum: time },
        minimum_fare_applied: minimum ? model.min_fare : null,
        demand_coefficient: surge !== 1 ? surge : null,
        paid_waiting: waitCharge,
      };
    }
    const total = b.fare_src === 'fixed' ? b.est_fare + waitCharge : Math.max(model.min_fare, breakdown.start_fee + breakdown.distance.sum + breakdown.time.sum) * surge + waitCharge;
    const rounded = Math.max(s.round_to, Math.round(total / s.round_to) * s.round_to);
    // the tariff may have changed since: then the parts would not add up to what was charged
    breakdown.exact = Math.abs(rounded - b.final_fare) <= s.round_to;
    breakdown.rounded_to = s.round_to;
  }
  return {
    ride: {
      number: numberOf(b.id), status: b.status, car: model?.name ?? b.car_model_id, from: b.from_text, via: b.via_text || null, to: b.to_text || null,
      ordered: day(b.created_at), driver_accepted: day(b.accepted_at), driver_arrived: day(b.arrived_at), started: day(b.started_at), finished: day(b.finished_at),
      waiting: b.arrived_at ? { minutes: Math.round(waitS / 60), free_minutes: Math.round(freeS / 60), paid_minutes: Math.round(paidWaitS / 60), per_minute: perMin } : null,
      planned: { km: b.est_distance_m != null ? Math.round(b.est_distance_m / 100) / 10 : null, minutes: b.est_duration_s != null ? Math.round(b.est_duration_s / 60) : null, price: b.est_fare },
      driven: b.final_distance_m != null ? { km: Math.round(b.final_distance_m / 100) / 10, minutes: Math.round((b.final_duration_s ?? 0) / 60) } : null,
      price: b.final_fare, breakdown,
      promo: b.promo_code ? { code: b.promo_code, discount: b.discount } : null, lime_used: b.laym_used || 0, tip: b.tip || 0, milliy_pass: !!b.pass_member,
      to_pay: b.due || null, payment: b.payment_method,
      cancelled_by: b.cancelled_by, cancel_fee: b.cancel_fee || 0,
    },
  };
}

/** The passenger's complaint about a ride: the admin's reports and the driver's card (as the app's own report, index.js addReport). */
async function complaint(db, user, number, text) {
  const t = String(text ?? '').trim().slice(0, 1000);
  if (t.length < 3) return { error: 'the complaint is empty' };
  const id = idOfNumber(number);
  const b = id
    ? await db.prepare('SELECT id FROM bookings WHERE id = ? AND passenger_id = ?').bind(id, user.id).first()
    : await db.prepare('SELECT id FROM bookings WHERE passenger_id = ? ORDER BY id DESC LIMIT 1').bind(user.id).first();
  if (number && !b) return { error: 'ride not found' };
  const n = await db.prepare('SELECT COUNT(*) AS n FROM reports WHERE user_id = ? AND created_at >= ?').bind(user.id, now() - 3600).first();
  if (n.n >= 10) return { error: 'too many reports this hour' };
  await db.prepare('INSERT INTO reports (user_id, role, booking_id, text, created_at) VALUES (?, ?, ?, ?, ?)').bind(user.id, 'passenger', b?.id ?? null, 'Chat: ' + t, now()).run();
  return { ok: true, ride: b ? numberOf(b.id) : null };
}

/** Why no orders come to this driver now: the same conditions the dispatch asks (bookings.js freeNear and the offer's query). */
async function driverStatus(db, user) {
  const d = await db.prepare('SELECT d.*, u.blocked AS user_blocked FROM drivers d JOIN users u ON u.id = d.user_id WHERE d.user_id = ?').bind(user.id).first();
  if (!d) return { error: 'not a driver: no driver account for this phone' };
  const s = await loadSettings(db);
  const t = now();
  const { results: classes } = await db.prepare('SELECT c.kind, c.status, c.off, c.note, m.name AS car FROM driver_classes c LEFT JOIN car_models m ON m.id = c.car_model_id WHERE c.user_id = ?').bind(user.id).all();
  const approved = classes.filter((c) => c.status === 'approved' && !c.off);
  const reasons = [];
  if (!d.verified) reasons.push('not approved yet: application ' + (d.app_status || 'not sent') + (d.app_note ? ' — ' + d.app_note : ''));
  if (d.blocked || d.user_blocked) reasons.push('blocked by the admin');
  if (s.driver_subs && !(d.sub_until > t)) reasons.push('the subscription ended' + (d.sub_until ? ' on ' + day(d.sub_until) : '') + ': buy one in the app');
  if (d.balance < s.min_balance) reasons.push('the balance ' + d.balance + " so'm is below the minimum " + s.min_balance + " so'm: top it up");
  if (!approved.length) reasons.push('no approved class switched on');
  if (d.status === 'offline') reasons.push('offline: go online in the app');
  else if (!d.located_at || t - d.located_at > s.driver_fresh_s) reasons.push('no fresh GPS from the phone: check location and internet');
  return {
    driver: {
      approved: !!d.verified, application: d.app_status || null, application_note: d.app_note || null, blocked: !!(d.blocked || d.user_blocked),
      subscription: s.driver_subs ? { active: d.sub_until > t, until: day(d.sub_until) } : 'not needed now',
      balance: d.balance, minimum_balance: s.min_balance, status: d.status,
      classes: classes.map((c) => ({ kind: c.kind, car: c.car, status: c.status, switched_off: !!c.off, note: c.note || null })),
    },
    reasons: reasons.length ? reasons : ['nothing blocks orders now: they come when a passenger near orders your class'],
  };
}

/** The owner's places and both subscriptions, with why the customers do not see a place (eatssub.js SUB_OK_SQL, bizsub.js LISTED_UNTIL). */
async function business(db, user) {
  const t = now();
  const s = await loadSettings(db);
  const [u, rests, places] = await Promise.all([
    db.prepare('SELECT eats_sub_until, eats_trial_used, biz_sub_until, wallet FROM users WHERE id = ?').bind(user.id).first(),
    db.prepare('SELECT id, name, review, review_note, is_open, is_active, work_days FROM eats_restaurants WHERE owner_id = ? ORDER BY id').bind(user.id).all(),
    db.prepare('SELECT id, name, section, review, review_note, enabled FROM vendors WHERE owner_id = ? ORDER BY id').bind(user.id).all(),
  ]);
  const eatsOk = !s.eats_subs || (u?.eats_sub_until ?? 0) > t;
  const bizOk = (u?.biz_sub_until ?? 0) > t;
  const restaurants = rests.results.map((r) => {
    const why = [];
    if (r.review === 'pending') why.push('waiting for the admin to approve it');
    if (r.review === 'rejected') why.push('sent back by the admin: ' + (r.review_note || 'no reason given'));
    if (!r.is_active) why.push('switched off by the admin');
    if (!eatsOk) why.push('the Milliy Eats subscription ended');
    if (!r.is_open) why.push('paused (closed for orders) in the app');
    if (!worksOn(r, weekdayOf(t))) why.push('today is not one of its working days (Manage → Working days)');
    return { name: r.name, review: r.review, open: !!r.is_open, seen_by_customers: !why.length, why_not: why };
  });
  const halls = places.results.map((v) => {
    const why = [];
    if (v.review === 'pending') why.push('waiting for the admin to approve it');
    if (v.review === 'rejected') why.push('sent back by the admin: ' + (v.review_note || 'no reason given'));
    if (!v.enabled) why.push('hidden by the admin');
    if (!bizOk) why.push('the Milliy Biznes subscription ended');
    return { name: v.name, kind: v.section === 'studio' ? 'studio' : 'wedding hall', review: v.review, seen_by_customers: !why.length, why_not: why };
  });
  return {
    restaurants,
    halls_and_studios: halls,
    eats_subscription: rests.results.length ? (s.eats_subs ? { active: eatsOk, until: day(u?.eats_sub_until), trial_used: !!u?.eats_trial_used } : 'not needed now') : null,
    biznes_subscription: places.results.length ? { active: bizOk, until: day(u?.biz_sub_until) } : null,
    wallet: u?.wallet ?? 0,
  };
}

/** Runs one tool for the person of this app's chat. */
export async function runTool(env, user, app, name, args) {
  const db = env.DB;
  const lim = Math.max(1, Math.min(10, Number(args?.limit) || 5));
  if (!TOOLS[app]?.some((x) => x.name === name)) return { error: 'unknown tool' };

  // ---- the passenger
  if (name === 'get_active_ride') {
    const b = await db.prepare(
      `SELECT b.id, b.status, b.from_text, b.to_text, b.est_fare, b.created_at, u.name AS driver, COALESCE(dc.plate, d.plate) AS plate, m.name AS car
       FROM bookings b LEFT JOIN users u ON u.id = b.driver_id LEFT JOIN drivers d ON d.user_id = b.driver_id
       LEFT JOIN driver_classes dc ON dc.user_id = b.driver_id AND dc.car_model_id = b.car_model_id LEFT JOIN car_models m ON m.id = b.car_model_id
       WHERE b.passenger_id = ? AND b.status IN ('SEARCHING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS') ORDER BY b.id DESC LIMIT 1`).bind(user.id).first();
    return b ? { ride: { ...b, id: undefined, number: numberOf(b.id), created_at: day(b.created_at) } } : { ride: null };
  }
  if (name === 'get_recent_rides') {
    const { results } = await db.prepare('SELECT id, status, from_text, to_text, est_fare, final_fare, cancel_fee, created_at, finished_at FROM bookings WHERE passenger_id = ? ORDER BY id DESC LIMIT ?').bind(user.id, lim).all();
    return { rides: results.map((r) => ({ ...r, id: undefined, number: numberOf(r.id), created_at: day(r.created_at), finished_at: day(r.finished_at) })) };
  }
  if (name === 'get_ride_detail') return rideDetail(db, user, args?.number);
  if (name === 'get_eats_orders') {
    const { results } = await db.prepare('SELECT o.number, o.status, o.total, o.cancel_reason, o.created_at, r.name AS restaurant FROM eats_orders o JOIN eats_restaurants r ON r.id = o.restaurant_id WHERE o.user_id = ? ORDER BY o.id DESC LIMIT ?').bind(user.id, lim).all();
    return { orders: results.map((r) => ({ ...r, created_at: day(r.created_at) })) };
  }
  if (name === 'get_wallet') {
    const u = await db.prepare('SELECT wallet, laym, pass_until FROM users WHERE id = ?').bind(user.id).first();
    return { wallet: u?.wallet ?? 0, lime: u?.laym ?? 0, pass_active_until: u?.pass_until > now() ? day(u.pass_until) : null };
  }
  if (name === 'get_rules') {
    const s = await loadSettings(db);
    return { cancel_fee: s.cancel_fee, cancel_free_seconds: s.cancel_free_s, free_wait_seconds: s.free_wait_s, wait_per_minute: s.wait_per_min, fixed_price_with_destination: !!s.fixed_price, pass_price: s.pass_price, pass_days: s.pass_days };
  }
  if (name === 'file_complaint') return complaint(db, user, args?.number, args?.text);
  if (name === 'report_lost_item') {
    // the last finished ride only: its driver is the one who may still have it (an older one goes through an operator)
    const id = (await db.prepare("SELECT id FROM bookings WHERE passenger_id = ? AND status = 'COMPLETED' ORDER BY id DESC LIMIT 1").bind(user.id).first())?.id;
    if (!id) return { error: 'no finished ride' };
    try {
      await lostCreate(env, user, { booking_id: id, text: args?.text });
      return { ok: true, ride: numberOf(id), note: 'the driver got a push; if he finds it he calls you to give it back; an operator follows it in a new chat in Support' };
    } catch (e) {
      return { error: e?.message || 'could not' };
    }
  }
  if (name === 'cancel_eats_order') {
    const o = await db.prepare('SELECT id FROM eats_orders WHERE number = ? AND user_id = ?').bind(String(args?.number ?? '').trim().toUpperCase(), user.id).first();
    if (!o) return { error: 'order not found' };
    try {
      await orderCancel(env, user, o.id, 'Mijoz chat orqali bekor qildi');
      return { ok: true };
    } catch (e) {
      return { error: e?.message || 'could not' };
    }
  }

  // ---- the driver
  if (name === 'get_my_status') return driverStatus(db, user);
  if (name === 'get_my_trips') {
    const { results } = await db.prepare('SELECT id, status, from_text, to_text, final_fare, cancelled_by, created_at FROM bookings WHERE driver_id = ? ORDER BY id DESC LIMIT ?').bind(user.id, lim).all();
    return { trips: results.map((r) => ({ ...r, id: undefined, number: numberOf(r.id), created_at: day(r.created_at) })) };
  }
  if (name === 'get_driver_rules') {
    const s = await loadSettings(db);
    return {
      subscription: s.driver_subs ? { day: s.driver_sub_day, week: s.driver_sub_week, month: s.driver_sub_month, trial_days: s.driver_trial_days } : 'not needed now',
      minimum_balance: s.min_balance, seconds_to_accept_an_offer: s.offer_seconds,
    };
  }

  // ---- the owner
  if (name === 'get_my_business') return business(db, user);
  if (name === 'get_restaurant_orders') {
    const { results } = await db.prepare('SELECT o.number, o.status, o.total, o.cancel_reason, o.created_at, r.name AS restaurant FROM eats_orders o JOIN eats_restaurants r ON r.id = o.restaurant_id WHERE r.owner_id = ? ORDER BY o.id DESC LIMIT ?').bind(user.id, lim).all();
    return { orders: results.map((r) => ({ ...r, created_at: day(r.created_at) })) };
  }
  if (name === 'get_business_rules') {
    const s = await loadSettings(db);
    return {
      eats: s.eats_subs ? { week: s.eats_sub_week, month: s.eats_sub_month, trial_days: s.eats_trial_days } : 'not needed now',
      halls_and_studios: { month: s.biz_sub_price, trial_days: s.biz_trial_days },
    };
  }
  return fail(400, 'unknown_tool', 'unknown tool');
}

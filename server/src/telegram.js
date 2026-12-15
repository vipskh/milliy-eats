// Signing in with Telegram (free, instead of an SMS code). The app asks /v1/auth/tg/start for a token and opens t.me/<bot>?start=<token>;
// the bot asks the person to share his number (a button: Telegram sends the number of the account, it cannot be typed, and we check it is
// his own); the app asks /v1/auth/tg/<token> until it is done and gets its session, like after an SMS code. A token lives ten minutes and
// is used once. Secrets: TELEGRAM_BOT_TOKEN, TG_WEBHOOK_SECRET (Telegram sends it back in a header); var TG_BOT_NAME (the bot's username).
import { fail, json, normPhone, now } from './lib.js';

const TTL_S = 600;

const api = (env, method, body) =>
  fetch((env.TG_API_URL || 'https://api.telegram.org') + '/bot' + env.TELEGRAM_BOT_TOKEN + '/' + method, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch((e) => console.log('telegram', (e && e.message) || e));

const say = (env, chatId, text, markup) => api(env, 'sendMessage', { chat_id: chatId, text, ...(markup ? { reply_markup: markup } : {}) });

const token = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** A new sign-in: the token and the link that opens the bot with it. */
export async function tgStart(env, body) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TG_BOT_NAME) fail(503, 'tg_off', 'Telegram orqali kirish sozlanmagan');
  const role = body.role === 'driver' ? 'driver' : body.role === 'owner' ? 'owner' : 'passenger';
  const t = token();
  await env.DB.prepare('INSERT INTO tg_logins (token, role, register, created_at) VALUES (?, ?, ?, ?)').bind(t, role, body.register === true ? 1 : 0, now()).run();
  return { token: t, url: `https://t.me/${env.TG_BOT_NAME}?start=${t}`, expires_in: TTL_S };
}

/** The app asking: waiting, or done (then the session, once). */
export async function tgStatus(env, t, signInPhone) {
  const row = await env.DB.prepare('SELECT * FROM tg_logins WHERE token = ?').bind(t).first();
  if (!row || now() - row.created_at > TTL_S) fail(410, 'expired', 'Vaqt tugadi, qaytadan urinib ko‘ring');
  if (row.status === 'used') fail(410, 'used', 'Bu kirish allaqachon ishlatilgan');
  if (row.status !== 'done') return { status: 'waiting' };
  // taken once: two requests cannot both get a session
  const r = await env.DB.prepare("UPDATE tg_logins SET status = 'used' WHERE token = ? AND status = 'done'").bind(t).run();
  if (r.meta.changes !== 1) fail(410, 'used', 'Bu kirish allaqachon ishlatilgan');
  return { status: 'done', ...(await signInPhone(env, row.phone, row.role, !!row.register)) };
}

/** What Telegram sends the bot: /start <token>, and the shared contact. Always answers 200 (Telegram retries anything else). */
export async function tgWebhook(env, req, u) {
  if (!env.TG_WEBHOOK_SECRET || req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TG_WEBHOOK_SECRET) return new Response('forbidden', { status: 403 });

  const msg = u?.message;
  if (!msg?.chat?.id) return json({ ok: true });
  const chat = msg.chat.id;
  const fresh = now() - TTL_S;

  if (typeof msg.text === 'string' && msg.text.startsWith('/start')) {
    const t = msg.text.split(/\s+/)[1] ?? '';
    const r = /^[0-9a-f]{32}$/.test(t)
      ? await env.DB.prepare("UPDATE tg_logins SET chat_id = ? WHERE token = ? AND status = 'new' AND created_at > ?").bind(chat, t, fresh).run()
      : null;
    if (!r || r.meta.changes !== 1) {
      await say(env, chat, 'Milliy ilovasida «Telegram orqali kirish» tugmasini bosing.');
      return json({ ok: true });
    }
    await say(env, chat, 'Milliy ilovasiga kirish uchun pastdagi tugmani bosib, raqamingizni yuboring.', {
      keyboard: [[{ text: '📱 Raqamni yuborish', request_contact: true }]],
      resize_keyboard: true,
      one_time_keyboard: true,
    });
    return json({ ok: true });
  }

  if (msg.contact) {
    // only the person's own number (a contact of somebody else is refused)
    if (!msg.from || msg.contact.user_id !== msg.from.id) {
      await say(env, chat, 'Faqat o‘zingizning raqamingizni yuboring: «📱 Raqamni yuborish» tugmasini bosing.');
      return json({ ok: true });
    }
    const phone = normPhone(msg.contact.phone_number);
    if (!phone) {
      await say(env, chat, 'Bu raqam O‘zbekiston raqami emas. Milliy faqat +998 raqamlar bilan ishlaydi.', { remove_keyboard: true });
      return json({ ok: true });
    }
    const row = await env.DB.prepare("SELECT token FROM tg_logins WHERE chat_id = ? AND status = 'new' AND created_at > ? ORDER BY created_at DESC LIMIT 1").bind(chat, fresh).first();
    if (!row) {
      await say(env, chat, 'Vaqt tugadi. Ilovada «Telegram orqali kirish»ni yana bosing.', { remove_keyboard: true });
      return json({ ok: true });
    }
    await env.DB.prepare("UPDATE tg_logins SET phone = ?, status = 'done' WHERE token = ? AND status = 'new'").bind(phone, row.token).run();
    await say(env, chat, '✅ Tayyor! Milliy ilovasiga qayting.', { remove_keyboard: true });
    return json({ ok: true });
  }

  await say(env, chat, 'Milliy ilovasida «Telegram orqali kirish» tugmasini bosing.');
  return json({ ok: true });
}

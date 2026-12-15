// Milliy Assistant: Gemini answers from the person's own account — a passenger (Milliy Go), a driver (Milliy Driver) or an owner (Milliy
// Biznes), each app with its own tools and instructions (src/aitools.js, which read only their rows) — in their language (Uzbek,
// Russian or English); when it cannot help, or the passenger asks for a person, the chat is handed to the operators: it shows in the
// admin console's Support, the operator answers there, and the answer comes into the same chat in the app (a live note and a push).
// The app reads the answer as Server-Sent Events (the shapes of the app's services/assistant.ts). The Gemini key, the model and on/off
// are the admin's (Milliy Admin -> AI assistant, src/aikey.js). With no key or switched off every message goes to the operators.
import { fail, now } from './lib.js';
import { push } from './push.js';
import { live } from './live.js';
import { aiConfig } from './aikey.js';
import { liveStaff } from './staff.js';
import { SYSTEMS, TOOLS, runTool } from './aitools.js';

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models/';
/** Tool rounds in one answer at most. */
const ROUNDS = 4;

/** Words that mean danger: answered at once, without Gemini, with 112 and the SOS. */
const DANGER = /\b(xavf\w*|qo['‘’]?rqyapman|yordam bering|hujum|zo['‘’]?rlik|опасн\w*|помогите|угрож\w*|насили\w*|danger\w*|emergency|unsafe|threat\w*|assault\w*|harass\w*|police|politsiya|полици\w*|112)\b/i;
/** Words that ask for a person. */
const HUMAN = /\b(operator|оператор|odam bilan|jonli|живой|человек|human|real person|agent|support team)\b/i;

// ---------------------------------------------------------------- the chat

async function chatOf(db, user, id, app) {
  if (!id) return null;
  // one phone may be a passenger, a driver and an owner: each app keeps its own chat
  const c = await db.prepare('SELECT * FROM support_chats WHERE id = ? AND user_id = ? AND app = ?').bind(Number(id), user.id, app).first();
  return c && c.status !== 'closed' ? c : null;
}

async function addMsg(db, chatId, role, text, name = '', staffId = null) {
  const t = now();
  const r = await db.prepare('INSERT INTO support_messages (chat_id, role, text, name, at, staff_id) VALUES (?, ?, ?, ?, ?, ?)').bind(chatId, role, text, name, t, staffId).run();
  await db.prepare('UPDATE support_chats SET updated_at = ? WHERE id = ?').bind(t, chatId).run();
  return r.meta.last_row_id;
}

async function handoff(db, chat, summary) {
  await db.prepare("UPDATE support_chats SET status = 'waiting', topic = ? WHERE id = ? AND status = 'ai'").bind(String(summary || '').slice(0, 200), chat.id).run();
  // the operators' Support pages hear of it at once
  liveStaff(db, { t: 'support', id: chat.id, ev: 'new' });
}

/** The buttons under an answer (the app's AssistantShortcut: services/assistant.ts), from what the tools read, in the passenger's language. */
const BTN = {
  receipt: { uz: ' cheki', ru: ' — чек', en: ' receipt' },
  trip: { uz: 'Safar tafsiloti', ru: 'Детали поездки', en: 'Trip details' },
  ride: { uz: 'Safarni ko‘rish', ru: 'Открыть поездку', en: 'Open the ride' },
  order: { uz: 'Buyurtma ', ru: 'Заказ ', en: 'Order ' },
  wallet: { uz: 'Hamyon', ru: 'Кошелёк', en: 'Wallet' },
};
function buttonsOf(name, response, lang) {
  // as the app's own answer did: the newest finished ride only, its receipt and its details (the others are in the text)
  if (name === 'get_recent_rides') {
    const r = (response.rides ?? []).find((x) => x.status === 'COMPLETED');
    if (!r) return [];
    const id = 'b' + (Number(String(r.number).slice(1)) - 1000);
    return [
      { label: r.number + BTN.receipt[lang], screen: 'receipt', id },
      { label: BTN.trip[lang], screen: 'trip', id },
    ];
  }
  if (name === 'get_active_ride' && response.ride) return [{ label: BTN.ride[lang], screen: 'book_ride' }];
  // one button: the order on its way if there is one, else the newest (not every order the tool read)
  if (name === 'get_eats_orders') {
    const list = response.orders ?? [];
    const o = list.find((x) => !['DELIVERED', 'CANCELLED'].includes(x.status)) ?? list[0];
    return o ? [{ label: BTN.order[lang] + o.number, screen: 'order', id: o.number }] : [];
  }
  if (name === 'get_wallet') return [{ label: BTN.wallet[lang], screen: 'wallet' }];
  return [];
}

/** Asks Gemini (with the tools) and returns { text, handed, shortcuts }. */
async function gemini(env, user, chat, ai, lang = 'uz') {
  const db = env.DB;
  // the whole chat, from its first message: it is remembered until it is closed or a new chat is started
  const { results } = await db.prepare('SELECT role, text FROM support_messages WHERE chat_id = ? ORDER BY id').bind(chat.id).all();
  const contents = results.filter((m) => m.role === 'user' || m.role === 'ai').map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }));
  const model = ai.model;
  let handed = false;
  // the buttons of what the tools read (a ride's receipt, an order, the wallet), at most 4, each once
  const shortcuts = [];
  const add = (b) => {
    for (const x of b) if (shortcuts.length < 4 && !shortcuts.some((y) => y.screen === x.screen && y.id === x.id)) shortcuts.push(x);
  };
  for (let round = 0; round < ROUNDS; round++) {
    // GEMINI_URL: tests point it at their own fake Gemini
    const res = await fetch((env.GEMINI_URL || GEMINI) + encodeURIComponent(model) + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': ai.key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEMS[chat.app] ?? SYSTEMS.go } ] },
        contents,
        tools: [{ functionDeclarations: TOOLS[chat.app] ?? TOOLS.go }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 600 },
      }),
    });
    if (!res.ok) throw new Error('gemini ' + res.status + ' ' + (await res.text()).slice(0, 300));
    const j = await res.json();
    const content = j.candidates?.[0]?.content;
    const parts = content?.parts ?? [];
    const calls = parts.filter((p) => p.functionCall);
    if (!calls.length) return { text: parts.map((p) => p.text ?? '').join('').trim(), handed, shortcuts: handed ? [] : shortcuts };
    // the model's turn goes back unchanged (its thought signatures with it), then the tools' answers
    contents.push({ role: 'model', parts });
    const answers = [];
    for (const p of calls) {
      const { name, args } = p.functionCall;
      let response;
      if (name === 'handoff_to_operator') {
        await handoff(db, chat, args?.summary);
        handed = true;
        response = { ok: true };
      } else {
        response = await runTool(env, user, chat.app ?? 'go', name, args).catch(() => ({ error: 'could not read' }));
        // the buttons open Milliy Go's screens: only there
        if ((chat.app ?? 'go') === 'go') add(buttonsOf(name, response, lang));
      }
      answers.push({ functionResponse: { name, response } });
    }
    contents.push({ role: 'user', parts: answers });
  }
  return { text: '', handed, shortcuts: [] };
}

const SAFETY = {
  uz: 'Agar xavf ostida bo‘lsangiz, darhol **112** ga qo‘ng‘iroq qiling. Safar paytida xavfsizlik oynasidagi **Emergency** tugmasi 112 ni chaqiradi va ishonchli kontaktlaringizga jonli havolani yuboradi. Xavfsiz joyga yetgach, bu yerda yozing — operator yordam beradi.',
  ru: 'Если вы в опасности, сразу звоните **112**. Во время поездки кнопка **Emergency** в окне безопасности вызывает 112 и отправляет вашим доверенным контактам живую ссылку. Когда будете в безопасности, напишите здесь — оператор поможет.',
  en: 'If you are in danger, call **112** now. During a trip the **Emergency** button in the safety toolkit calls 112 and sends your trusted contacts a live link. Once you are safe, write here and an operator will help.',
};
const HANDED = {
  uz: 'Murojaatingiz operatorga yuborildi. Javob shu suhbatga keladi — bildirishnoma ham yuboramiz.',
  ru: 'Ваше обращение передано оператору. Ответ придёт в этот чат, мы также пришлём уведомление.',
  en: 'Your request went to an operator. The answer will come into this chat, and we will send you a notification.',
};
const WAITING = {
  uz: 'Xabaringiz operatorga yetkazildi. Tez orada javob beradi.',
  ru: 'Сообщение передано оператору. Скоро ответит.',
  en: 'Your message reached the operator. They will answer soon.',
};
/** The passenger's language, roughly: Cyrillic is Russian, Uzbek words are Uzbek, else English. */
const langOf = (t) => (/[а-яё]/i.test(t) ? 'ru' : /\b(salom|qanday|qayer|qachon|nega|pul|haydovchi|buyurtma|safar|rahmat|iltimos|yo['‘’]q|kerak|bor)\w*/i.test(t) || /[oʻg]['‘’]/i.test(t) ? 'uz' : 'en');

/** Server-Sent Events, the app's shapes (services/assistant.ts AssistantEvent). */
function sse(events) {
  const body = events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join('');
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store' } });
}

/** POST /v1/assistant/chat {conversationId?, message}: one message; `app` comes from the token's role (index.js). The answer as SSE. */
export async function assistantChat(env, user, body, app = 'go') {
  const db = env.DB;
  const text = String(body?.message ?? '').trim().slice(0, 2000);
  if (!text) fail(400, 'empty', 'Xabar bo‘sh');
  let chat = await chatOf(db, user, body?.conversationId, app);
  if (body?.conversationId && !chat) fail(404, 'conversation_not_found', 'Suhbat topilmadi');
  if (!chat) {
    const t = now();
    const r = await db.prepare('INSERT INTO support_chats (user_id, app, created_at, updated_at) VALUES (?, ?, ?, ?)').bind(user.id, app, t, t).run();
    chat = await db.prepare('SELECT * FROM support_chats WHERE id = ?').bind(r.meta.last_row_id).first();
  }
  const lang = langOf(text);
  await addMsg(db, chat.id, 'user', text);
  const ev = [['conversation', { id: String(chat.id) }]];
  const answer = async (reply, role = 'ai') => {
    const id = await addMsg(db, chat.id, role, reply);
    ev.push(['text', { delta: reply }], ['done', { messageId: String(id), stopReason: 'end_turn' }]);
  };

  // danger: at once, no model
  if (DANGER.test(text)) {
    await answer(SAFETY[lang]);
    return sse(ev);
  }
  // already with the operators: the message waits for them
  if (chat.status === 'waiting' || chat.status === 'operator') {
    liveStaff(db, { t: 'support', id: chat.id, ev: 'message' });
    ev.push(['handoff', { status: chat.status }]);
    if (chat.status === 'waiting') await answer(WAITING[lang], 'system');
    else ev.push(['done', { messageId: '', stopReason: 'operator' }]);
    return sse(ev);
  }
  // asked for a person, or the AI off or without a key: to the operators
  const ai = await aiConfig(env);
  if (HUMAN.test(text) || !ai.on || !ai.key) {
    await handoff(db, chat, text);
    ev.push(['handoff', { status: 'waiting' }]);
    await answer(HANDED[lang], 'system');
    return sse(ev);
  }
  ev.push(['status', { tool: 'gemini', label: lang === 'ru' ? 'Смотрю ваши данные' : lang === 'uz' ? 'Ma’lumotlaringizni ko‘ryapman' : 'Looking at your account' }]);
  let out;
  try {
    out = await gemini(env, user, chat, ai, lang);
  } catch (e) {
    console.log('assistant', e && e.message);
    // the model failed: a person takes it
    await handoff(db, chat, text);
    ev.push(['handoff', { status: 'waiting' }]);
    await answer(HANDED[lang], 'system');
    return sse(ev);
  }
  if (out.handed) ev.push(['handoff', { status: 'waiting' }]);
  // the buttons go before the text's 'done' (the app puts them under the answer)
  if (out.shortcuts?.length) ev.push(['shortcuts', { shortcuts: out.shortcuts }]);
  await answer(out.text || HANDED[lang]);
  return sse(ev);
}

/** A chat opened for the passenger by the server itself (a lost item: src/inbox.js), straight to the operators. Returns its id. */
export async function openOperatorChat(db, userId, topic, firstText) {
  const t = now();
  const r = await db.prepare("INSERT INTO support_chats (user_id, status, topic, created_at, updated_at) VALUES (?, 'waiting', ?, ?, ?)").bind(userId, String(topic).slice(0, 200), t, t).run();
  const id = r.meta.last_row_id;
  await addMsg(db, id, 'user', firstText);
  await addMsg(db, id, 'system', 'Murojaatingiz operatorga yuborildi. Haydovchidan ham so‘radik — javob shu suhbatga keladi.');
  liveStaff(db, { t: 'support', id, ev: 'new' });
  return id;
}

/** A line from the system into a chat (the driver's answer about a lost item), seen by the operators at once. */
export async function chatNote(db, chatId, text) {
  await addMsg(db, chatId, 'system', text);
  liveStaff(db, { t: 'support', id: chatId, ev: 'message' });
}

/** GET /v1/assistant/chat/:id?after=<message id>: the chat's state and its newer messages (the operator's answers). */
export async function assistantMessages(env, user, id, after) {
  const db = env.DB;
  const c = await db.prepare('SELECT id, status FROM support_chats WHERE id = ? AND user_id = ?').bind(Number(id), user.id).first();
  if (!c) fail(404, 'conversation_not_found', 'Suhbat topilmadi');
  const { results } = await db.prepare('SELECT id, role, text, name, at, (image IS NOT NULL) AS img FROM support_messages WHERE chat_id = ? AND id > ? ORDER BY id LIMIT 100').bind(c.id, Number(after) || 0).all();
  return { status: c.status, messages: results };
}

/** DELETE /v1/assistant/conversations/:id ("New chat"): closed for the passenger; an open request stays with the operators. */
export async function assistantClose(env, user, id) {
  await env.DB.prepare("UPDATE support_chats SET status = 'closed' WHERE id = ? AND user_id = ? AND status = 'ai'").bind(Number(id), user.id).run();
  return { ok: true };
}

/** Whether the AI answers (else the chat goes straight to the operators; the app still uses the chat). */
export async function assistantStatus(env) {
  const ai = await aiConfig(env);
  return { enabled: true, ai: ai.on && !!ai.key, model: ai.on && ai.key ? ai.model : null };
}

// ---------------------------------------------------------------- the operators (admin console)

/** The app an operator's answer is pushed to: the one the chat came from (src/push.js APPS: Milliy Go is 'taxi'). */
const pushApp = (app) => (app === 'driver' ? 'driver' : app === 'biznes' ? 'biznes' : 'taxi');

/** GET /admin/api/support-chats: the handed-over chats, waiting first. */
export async function adminSupportChats(db) {
  const { results } = await db.prepare(
    `SELECT c.id, c.status, c.app, c.topic, c.updated_at, u.phone, u.name,
       (SELECT text FROM support_messages m WHERE m.chat_id = c.id ORDER BY m.id DESC LIMIT 1) AS last
     FROM support_chats c JOIN users u ON u.id = c.user_id
     WHERE c.status IN ('waiting', 'operator') ORDER BY (c.status = 'waiting') DESC, c.updated_at DESC LIMIT 100`).all();
  return { chats: results };
}

/** GET /admin/api/support-chats/:id: the whole chat. */
export async function adminSupportChat(db, id) {
  const c = await db.prepare('SELECT c.*, u.phone, u.name FROM support_chats c JOIN users u ON u.id = c.user_id WHERE c.id = ?').bind(Number(id)).first();
  if (!c) fail(404, 'not_found', 'Suhbat topilmadi');
  const { results } = await db.prepare('SELECT id, role, text, name, at, (image IS NOT NULL) AS img FROM support_messages WHERE chat_id = ? ORDER BY id').bind(c.id).all();
  // a lost item's chat: the item, its ride and what the driver said
  const lost = await db.prepare(
    `SELECT l.id, l.booking_id, l.text, l.status, l.driver_answer, l.driver_note, l.driver_answered_at, l.driver_notified_at, du.name AS driver, du.phone AS driver_phone
     FROM lost_items l JOIN bookings b ON b.id = l.booking_id LEFT JOIN users du ON du.id = b.driver_id WHERE l.chat_id = ?`).bind(c.id).first();
  return { chat: c, messages: results, lost: lost ? { ...lost, number: 'T' + (1000 + lost.booking_id) } : null };
}

/** POST /admin/api/support-chats/:id {text, name?} answers; {close: true} closes. The passenger hears at once. */
export async function adminSupportReply(env, id, body) {
  const db = env.DB;
  const c = await db.prepare('SELECT * FROM support_chats WHERE id = ?').bind(Number(id)).first();
  if (!c) fail(404, 'not_found', 'Suhbat topilmadi');
  if (body?.close) {
    await db.prepare("UPDATE support_chats SET status = 'closed', updated_at = ? WHERE id = ?").bind(now(), c.id).run();
    live([c.user_id], { t: 'support', id: c.id });
    liveStaff(db, { t: 'support', id: c.id, ev: 'closed' });
    return { ok: true };
  }
  const text = String(body?.text ?? '').trim().slice(0, 2000);
  if (!text) fail(400, 'empty', 'Javob bo‘sh');
  const name = String(body?.name ?? 'Milliy').trim().slice(0, 40) || 'Milliy';
  await db.prepare("UPDATE support_chats SET status = 'operator' WHERE id = ?").bind(c.id).run();
  const msgId = await addMsg(db, c.id, 'operator', text, name, body?.staff_id ?? null);
  // the other operators see it answered
  liveStaff(db, { t: 'support', id: c.id, ev: 'answered' });
  live([c.user_id], { t: 'support', id: c.id });
  push(c.user_id, pushApp(c.app), 'Milliy Support', text.slice(0, 120), { type: 'support', chat_id: c.id });
  return { ok: true, id: msgId };
}

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX = 5 * 1024 * 1024;

/** POST /staff/api/chats/:id/image?text=: an operator's photo (the body is the picture), with an optional caption. */
export async function supportPhotoPut(env, id, req, staff, caption) {
  const db = env.DB;
  if (!env.DOCS) fail(503, 'no_storage', 'Rasm ombori sozlanmagan');
  const c = await db.prepare('SELECT id, user_id, status FROM support_chats WHERE id = ?').bind(Number(id)).first();
  if (!c) fail(404, 'not_found', 'Suhbat topilmadi');
  if (c.status === 'closed') fail(409, 'closed', 'Suhbat yopilgan');
  const mime = (req.headers.get('Content-Type') || '').split(';')[0].trim();
  if (!PHOTO_TYPES.includes(mime)) fail(400, 'bad_type', 'Rasm jpeg, png yoki webp bo‘lsin');
  const buf = await req.arrayBuffer();
  if (buf.byteLength < 100) fail(400, 'empty', 'Rasm bo‘sh');
  if (buf.byteLength > PHOTO_MAX) fail(413, 'too_big', 'Rasm 5 MB dan kichik bo‘lsin');
  const key = `support/${c.id}/${now()}-${crypto.randomUUID().slice(0, 8)}`;
  await env.DOCS.put(key, buf, { httpMetadata: { contentType: mime } });
  const text = String(caption ?? '').trim().slice(0, 2000);
  await db.prepare("UPDATE support_chats SET status = 'operator' WHERE id = ?").bind(c.id).run();
  const msgId = await addMsg(db, c.id, 'operator', text, staff.name, staff.id);
  await db.prepare('UPDATE support_messages SET image = ? WHERE id = ?').bind(key, msgId).run();
  liveStaff(db, { t: 'support', id: c.id, ev: 'answered' });
  live([c.user_id], { t: 'support', id: c.id });
  push(c.user_id, pushApp(c.app), 'Milliy Support', text ? '📷 ' + text.slice(0, 110) : '📷 Rasm', { type: 'support', chat_id: c.id });
  return { ok: true, id: msgId };
}

/** A chat's photo: for the operators (userId null) or only for the chat's own passenger. */
export async function supportPhotoGet(env, msgId, userId = null) {
  const r = await env.DB.prepare('SELECT m.image, c.user_id FROM support_messages m JOIN support_chats c ON c.id = m.chat_id WHERE m.id = ?').bind(Number(msgId)).first();
  if (!r?.image || (userId !== null && r.user_id !== userId)) fail(404, 'not_found', 'Rasm topilmadi');
  const obj = env.DOCS ? await env.DOCS.get(r.image) : null;
  if (!obj) fail(404, 'not_found', 'Rasm topilmadi');
  return new Response(obj.body, { headers: { 'Content-Type': obj.httpMetadata?.contentType || 'image/jpeg', 'Cache-Control': 'private, max-age=86400' } });
}

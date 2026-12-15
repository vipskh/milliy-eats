import { RESTS } from '@/data/eats';
import { COURIER_SIZES, courierPrice, PASS_PLANS } from '@/data/misc';
import { PLACES, SAVED, type Place } from '@/data/places';
import { fareRows } from '@/data/trips';
import { DRIVER, carLabel } from '@/data/vehicles';
import { money } from '@/lib/format';
import { taxiOn } from '@/services/taxi';
import { BOOKING_FEE, CANCEL_FEE } from '@/lib/pricing';
import type { AssistantEvent, AssistantShortcut } from '@/services/assistant';
import { useAccount } from '@/store/account';
import { useApp } from '@/store/app';
import { useEats } from '@/store/eats';
import { quote, useRide } from '@/store/ride';
import { selectedPay, selectedPromo, useWallet } from '@/store/wallet';

/**
 * On-device Milliy Assistant, used when Claude isn't reachable (no server, no ANTHROPIC_API_KEY, or
 * EXPO_PUBLIC_ASSISTANT=offline). It answers the common questions from the app's own stores with
 * simple intent matching, and streams its reply with the same events as the server.
 */
type Reply = { status: string; text: string; shortcuts?: AssistantShortcut[] };

type Intent = { test: RegExp; answer: (q: string) => Reply };

const INTENTS: Intent[] = [
  { test: /\b(danger|unsafe|emergency|threat|hurt|assault|harass|911)\b/, answer: safetyNow },
  { test: /\b(lost|left|forgot|missing)\b.*\b(item|phone|bag|wallet|keys?|umbrella|jacket|something|laptop|airpods)\b|\blost item/, answer: lostItem },
  { test: /\b(where('s| is)? (my )?(driver|car)|driver.*(eta|arriv|where|late)|current ride|ride status|my ride now)\b/, answer: currentRide },
  { test: /\b(order|food|delivery|eats)\b.*\b(where|status|track|arriv|late|eta)\b|\b(where|status|track|arriv|late|eta)\b.*\b(order|food|delivery)\b/, answer: eatsStatus },
  { test: /\b(scheduled|upcoming|reserv\w*|next (scheduled )?ride|booked)\b/, answer: upcoming },
  { test: /\bcancel\w*\b/, answer: cancellation },
  { test: /\b(refund|charged?|overcharg\w*|wrong (fare|price)|fare review|dispute)\b/, answer: refund },
  { test: /\b(spent|spend|total)\b.*\b(month|week|rides?|trips?)\b|\bhow many (rides|trips)\b/, answer: spend },
  { test: /\b(last|recent|latest|previous)\b.*\b(trip|ride)\b|\breceipt\b|\bhow much did i (pay|spend)\b/, answer: lastTrip },
  { test: /\b(promo\w*|discount|coupon|code|voucher)\b/, answer: promos },
  { test: /\b(wallet|milliy cash|balance|payment|card|pay with apple pay)\b/, answer: wallet },
  { test: /\b(how much|price|cost|fare|estimate)\b.*\b(to|for)\b|\bride to\b/, answer: fare },
  { test: /\b(milliy pass|membership|subscription|pass)\b/, answer: pass },
  { test: /\b(safety|pin|share (my )?trip|trusted contact)\b/, answer: safety },
  { test: /\b(hungry|eat|food|dinner|lunch|breakfast|restaurant|pizza|sushi|burger|tacos?|curry|ramen|vegan|vegetarian|dessert)\b/, answer: restaurants },
  { test: /\b(courier|package|parcel|send something)\b/, answer: courier },
  { test: /\b(accessib\w*|hearing|deaf|wheelchair|service animal|screen reader)\b/, answer: accessibility },
  { test: /\bwhat can (i|you) do\b|\bguide to milliy\b|\bhow does milliy work\b/, answer: greeting },
  { test: /^(hi|hey|hello|yo|hiya|good (morning|afternoon|evening))\b/, answer: greeting },
];

export function localReply(question: string): Reply {
  const q = question.toLowerCase().replace(/['’]/g, "'");
  for (const intent of INTENTS) if (intent.test.test(q)) return intent.answer(q);
  return {
    status: 'Checking Milliy Help',
    text: 'I can help with your trips and receipts, Eats orders, payments, promos and how Milliy works. Try “What did I pay for my last trip?” or “How much is a ride to SFO?”',
    shortcuts: [{ label: 'Open Help', screen: 'help' }],
  };
}

/** Stream a reply like the server would: a status line, then the text in small chunks. */
export async function playLocal(question: string, onEvent: (e: AssistantEvent) => void, signal: AbortSignal) {
  // In server mode the restaurants and orders load with the Eats tab; load them here when the assistant is opened first.
  if (!RESTS.length) await useEats.getState().load(true).catch(() => {});
  const reply = localReply(question);
  onEvent({ type: 'status', tool: 'local', label: reply.status });
  await sleep(520, signal);
  for (const chunk of reply.text.match(/\S+\s*/g) ?? []) {
    onEvent({ type: 'text', delta: chunk });
    await sleep(22 + Math.min(40, chunk.length * 3), signal);
  }
  if (reply.shortcuts?.length) onEvent({ type: 'shortcuts', shortcuts: reply.shortcuts });
  onEvent({ type: 'done', messageId: `local_${Date.now()}`, stopReason: 'end_turn' });
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new Error('aborted'));
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new Error('aborted'));
    });
  });
}

// --- Answers -----------------------------------------------------------------------

const firstName = () => useApp.getState().user.first || 'there';
const completed = () => useRide.getState().trips.filter((t) => t.status !== 'canceled');

function greeting(): Reply {
  return {
    status: 'Checking your account',
    text: `Hi ${firstName()}! I can look up your trips and receipts, Eats orders, wallet and promos, estimate fares, or explain how anything in Milliy works. What do you need?`,
  };
}

function lastTrip(): Reply {
  const t = completed()[0];
  if (!t) return { status: 'Looking through your trips', text: 'You don’t have any finished trips yet.', shortcuts: [{ label: 'Book a ride', screen: 'book_ride' }] };
  const rows = fareRows(t)
    .map((r) => `- ${r.l}: ${r.v < 0 ? '-' + money(-r.v) : money(r.v)}`)
    .join('\n');
  return {
    status: 'Looking through your trips',
    text: `Your last trip was to **${t.dest}** on ${t.date} at ${t.time} with ${t.driver || 'your driver'} (${t.veh}). You paid **${money(t.price)}** with ${t.pay}:\n${rows}`,
    shortcuts: [
      { label: 'View receipt', screen: 'receipt', id: t.id },
      { label: 'Trip details', screen: 'trip', id: t.id },
    ],
  };
}

function spend(): Reply {
  const trips = completed();
  const total = trips.reduce((a, t) => a + t.price, 0);
  return {
    status: 'Looking through your trips',
    text: `You’ve taken **${trips.length} rides** recently for a total of **${money(total)}**. The biggest was ${[...trips].sort((a, b) => b.price - a.price)[0]?.dest ?? '-'}.`,
    shortcuts: [{ label: 'See activity', screen: 'activity' }],
  };
}

function currentRide(): Reply {
  const s = useRide.getState();
  const d = s.dest?.name ?? 'your destination';
  const car = `${carLabel(s.veh)} · ${DRIVER.plate}`;
  switch (s.ph) {
    case 'finding':
      return { status: 'Checking your ride', text: `We’re matching you with a nearby driver for your ride to **${d}**. It usually takes under a minute.` };
    case 'arriving':
      return {
        status: 'Checking your ride',
        text: s.arrived
          ? `**${DRIVER.first}** is waiting at your pickup in a ${car}. Your PIN is **${DRIVER.pin}**.`
          : `**${DRIVER.first}** is on the way in a ${car} (${DRIVER.rating}★). Check the plate before you get in, and share PIN **${DRIVER.pin}**.`,
      };
    case 'trip':
      return { status: 'Checking your ride', text: `You’re on your way to **${d}** with ${DRIVER.first}. You can share your trip status from the trip screen.` };
    default:
      return { status: 'Checking your ride', text: 'You don’t have a ride in progress right now.', shortcuts: [{ label: 'Book a ride', screen: 'book_ride' }] };
  }
}

function eatsStatus(): Reply {
  const { eActive, eOrders } = useEats.getState();
  if (eActive) {
    return {
      status: 'Checking your Eats orders',
      text: `Your **${eActive.rest}** order (${eActive.items}) is on the way. Track it live for the courier’s position and ETA.`,
      shortcuts: [{ label: 'Track order', screen: 'order', id: eActive.no }],
    };
  }
  const last = eOrders[0];
  return {
    status: 'Checking your Eats orders',
    text: last
      ? `No order is on the way right now. Your last one was **${last.rest}** on ${last.date} (${last.items}, ${money(last.total)}) — ${last.status.toLowerCase()}.`
      : 'You haven’t ordered on Milliy Eats yet.',
    shortcuts: [{ label: 'Open Eats', screen: 'eats' }],
  };
}

function upcoming(): Reply {
  const list = useRide.getState().upcoming;
  if (!list.length) return { status: 'Checking scheduled rides', text: 'You have no scheduled rides. You can reserve one from 20 minutes up to 7 days ahead.', shortcuts: [{ label: 'Book a ride', screen: 'book_ride' }] };
  return {
    status: 'Checking scheduled rides',
    text:
      list.length === 1
        ? `Your next scheduled ride is **${list[0]!.veh} to ${list[0]!.dest}** on ${list[0]!.when} (${list[0]!.price}). Canceling is free until 60 minutes before pickup.`
        : `You have ${list.length} scheduled rides:\n${list.map((u) => `- ${u.when}: ${u.veh} to ${u.dest} (${u.price})`).join('\n')}`,
    shortcuts: [{ label: 'See activity', screen: 'activity' }],
  };
}

function promos(): Reply {
  const w = useWallet.getState();
  const sel = selectedPromo(w);
  return {
    status: 'Checking your promotions',
    text: `${sel ? `**${sel.code}** applies to your next ride — ${sel.t.toLowerCase()} (${sel.s}).` : 'No promo is selected for your next ride.'}${
      w.promos.length > 1 ? `\nYou also have:\n${w.promos.filter((p) => p.code !== sel?.code).map((p) => `- ${p.code}: ${p.t}`).join('\n')}` : ''
    }`,
    shortcuts: [{ label: 'Promotions', screen: 'promotions' }],
  };
}

function wallet(): Reply {
  const w = useWallet.getState();
  const pay = selectedPay(w);
  return {
    status: 'Opening your wallet',
    text: `You have **${money(w.milliyCash)}** in Milliy Cash${w.useCash ? ', applied before your card' : ''}. Your default payment is **${pay.t}**, and you have ${w.pays.length} payment methods saved.`,
    shortcuts: [{ label: 'Open Wallet', screen: 'wallet' }],
  };
}

function fare(q: string): Reply {
  const place = findPlace(q);
  if (!place) return { status: 'Estimating fares', text: 'Where would you like to go? Tell me a place like “SFO”, “Ferry Building” or “Work”.', shortcuts: [{ label: 'Plan a ride', screen: 'book_ride' }] };
  const rows = ['go', 'comfort', 'xl'].map((vid) => {
    const r = quote(vid, place);
    return `- ${r.v.name}: **${money(r.total)}**${r.disc ? ` (was ${money(r.fare)})` : ''}`;
  });
  const promo = quote('go', place).promo;
  return {
    status: 'Estimating fares',
    text: `A ride to **${place.name}** takes about ${quote('go', place).minutes} min:\n${rows.join('\n')}${promo ? `\nThat includes your ${promo.code} promo.` : ''}`,
    shortcuts: [{ label: 'Book a ride', screen: 'book_ride' }],
  };
}

function findPlace(q: string): Place | null {
  const words = q.split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !['how', 'much', 'ride', 'the', 'cost', 'price', 'fare', 'for', 'from', 'get', 'estimate'].includes(w));
  const all = [...SAVED, ...PLACES];
  return all.find((p) => words.some((w) => p.name.toLowerCase().split(/\W+/).includes(w))) ?? all.find((p) => words.some((w) => p.name.toLowerCase().includes(w))) ?? null;
}

function restaurants(q: string): Reply {
  const words = q.split(/[^a-z]+/).filter((w) => w.length > 2);
  const fast = /\b(fast|quick|soon)\b/.test(q);
  const matches = RESTS.filter((r) => words.some((w) => `${r.name} ${r.cuisine} ${r.cat} ${r.diet.join(' ')}`.toLowerCase().includes(w.replace(/s$/, ''))));
  const pool = (matches.length ? matches : RESTS).filter((r) => !fast || r.tmax <= 30);
  const top = [...(pool.length ? pool : RESTS)].sort((a, b) => b.rating - a.rating || a.tmax - b.tmax).slice(0, 3);
  return {
    status: 'Searching Milliy Eats',
    text: `${matches.length ? 'Good picks' : top.some((r) => r.rating > 0) ? 'Top-rated right now' : 'Quick to your door right now'}:\n${top.map((r) => `- **${r.name}** — ${r.cuisine}, ${r.rating > 0 ? `${r.rating.toFixed(1)}★, ` : ''}${r.time} min${r.promo ? ` · ${r.promo}` : ''}`).join('\n')}`,
    shortcuts: top.slice(0, 2).map((r) => ({ label: r.name.length > 26 ? 'View restaurant' : r.name, screen: 'restaurant' as const, id: r.id })),
  };
}

function lostItem(): Reply {
  const t = completed()[0];
  return {
    status: 'Checking Milliy Help',
    text: `Sorry about that! Open the trip and tap **Find a lost item** — describe it and we’ll contact the driver. Support follows up within 24 hours.${t ? ` Was it your trip to ${t.dest} on ${t.date}?` : ''}`,
    shortcuts: t ? [{ label: 'Report lost item', screen: 'lost_item', id: t.id }] : [{ label: 'See activity', screen: 'activity' }],
  };
}

function refund(): Reply {
  const t = completed()[0];
  return {
    status: 'Checking Milliy Help',
    text: `Receipts show the trip fare, a ${money(BOOKING_FEE)} booking fee, promotions and tip. If a charge looks wrong, open the trip → **Get help** and request a fare review — support replies within 24 hours, and approved refunds return to your payment method in 5-10 business days.`,
    shortcuts: t ? [{ label: 'View receipt', screen: 'receipt', id: t.id }] : undefined,
  };
}

function cancellation(): Reply {
  return {
    status: 'Checking Milliy Help',
    text: `Canceling while we’re still finding a driver is free. Once a driver is on the way, it costs **${money(CANCEL_FEE)}**. Scheduled rides can be canceled free until 60 minutes before pickup.`,
  };
}

function pass(): Reply {
  const active = useAccount.getState().passActive;
  return {
    status: 'Checking your account',
    text: `${active ? 'You’re a Milliy Pass member. ' : ''}Milliy Pass is ${PASS_PLANS.map(([l, p]) => `${p} ${l.toLowerCase()}`).join(' or ')}, with up to 10% off rides, priority pickups, $0 Courier fees over $15 and free Reserve.`,
    shortcuts: [{ label: 'Milliy Pass', screen: 'milliy_pass' }],
  };
}

function safetyNow(): Reply {
  return {
    status: 'Checking Milliy Help',
    // Uzbekistan's number is 112 (the offline answer is what a taxi passenger gets when the server cannot be reached)
    text: taxiOn
      ? 'If you’re in danger, **call 112 now**. On a trip, the Emergency button in the safety toolkit calls 112 and sends your trusted contacts a live link. Once you’re safe, write here and an operator will help.'
      : 'If you’re in danger, **call 911 now**. On a trip, the Safety toolkit on the trip screen can call 911 and shares your live location and car details. Once you’re safe, I can help you report what happened.',
    shortcuts: [{ label: 'Open Help', screen: 'help' }],
  };
}

function safety(): Reply {
  return {
    status: 'Checking Milliy Help',
    text: 'Always check the plate and car before you get in, and give the driver your 4-digit PIN to start the trip. You can share trip status with trusted contacts, and RideCheck checks in if a trip stops unexpectedly.',
    shortcuts: [{ label: 'Safety settings', screen: 'settings' }],
  };
}

function accessibility(): Reply {
  return {
    status: 'Checking Milliy Help',
    text: 'Turn on **Hearing support** in Settings so drivers text instead of call. Ride preferences let you ask for a quiet ride, and service animals are always welcome.',
    shortcuts: [{ label: 'Open Settings', screen: 'settings' }],
  };
}

function courier(): Reply {
  return {
    status: 'Checking Milliy Help',
    text: `Courier sends a package across town: ${COURIER_SIZES.map(([label], i) => `${label} ${money(courierPrice(i))}`).join(', ')}. Add pickup, drop-off and the recipient, and track it like a ride.`,
    shortcuts: [{ label: 'Send a package', screen: 'courier' }],
  };
}

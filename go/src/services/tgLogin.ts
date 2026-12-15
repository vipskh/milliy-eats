import { Linking } from 'react-native';

import { setToken, taxi } from './taxi';

/**
 * Signing in with Telegram (free, instead of an SMS code): the server gives a one-time link to the bot, Telegram opens, the person shares
 * his own number there with the bot's button, and this asks the server every 2 s until it is done (ten minutes at most), then keeps the
 * session as after an SMS code. null when it ran out or `stop()` said to stop (the screen was left).
 */
export async function tgLogin(role: 'passenger' | 'driver' | 'owner', register = false, stop: () => boolean = () => false) {
  const s = await taxi.tgStart(role, register);
  await Linking.openURL(s.url);
  const until = Date.now() + s.expires_in * 1000;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 2000));
    if (stop()) return null;
    const r = await taxi.tgStatus(s.token);
    if (r.status === 'done' && r.token && r.user) {
      await setToken(r.token);
      const [first = '', ...rest] = (r.user.name || '').split(' ');
      return { user: r.user, first, last: rest.join(' '), isNew: !!r.is_new };
    }
  }
  return null;
}

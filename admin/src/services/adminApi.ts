import * as SecureStore from 'expo-secure-store';

import { config } from './config';

/** The admin console talks to the taxi server's admin API (taxi-server/src/admin.js) when EXPO_PUBLIC_TAXI_URL is set. */
export const adminLive = !!config.taxiUrl;

export class AdminError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const KEY = 'milliy.admin.password';
let password: string | null = null;

/** The admin password is typed on the sign-in screen and kept in the phone's secure storage; it is never part of the app. */
export async function loadPassword() {
  try {
    password = (await SecureStore.getItemAsync(KEY)) || null;
  } catch {
    password = null;
  }
  return password;
}

export async function savePassword(p: string | null) {
  password = p;
  try {
    if (p) await SecureStore.setItemAsync(KEY, p);
    else await SecureStore.deleteItemAsync(KEY);
  } catch {
    // the password then lasts until the app is closed
  }
}

/** The Authorization header of the admin's session (the driver's document photos are loaded with it). */
export const adminAuthHeader = () => ({ Authorization: 'Bearer ' + (password ?? '') });

export async function adminCall<T>(method: string, path: string, body?: unknown): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  let res: Response;
  try {
    res = await fetch(config.taxiUrl + '/admin/api' + path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (password ?? '') },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctl.signal,
    });
  } catch {
    throw new AdminError(0, 'Server bilan aloqa yo‘q');
  } finally {
    clearTimeout(timer);
  }
  const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & T;
  if (!res.ok) throw new AdminError(res.status, j.error?.message ?? 'Server xatosi');
  return j;
}

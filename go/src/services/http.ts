import { config } from './config';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

let accessToken: string | null = null;

/** Set after sign-in; attached as a bearer token to every request. */
export const setAccessToken = (t: string | null) => {
  accessToken = t;
};

export const getAccessToken = () => accessToken;

/**
 * Minimal JSON client for the Milliy API (`server/`). Errors follow the server's
 * `{ error: { code, message } }` shape.
 */
export async function api<T>(path: string, init: Omit<RequestInit, 'body'> & { body?: unknown } = {}): Promise<T> {
  if (!config.apiUrl) throw new ApiError(0, 'no_api', 'EXPO_PUBLIC_API_URL is not set');
  const res = await fetch(config.apiUrl.replace(/\/$/, '') + path, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : null),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : null),
      ...init.headers,
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const e = data?.error ?? {};
    throw new ApiError(res.status, e.code ?? 'http_error', e.message ?? res.statusText);
  }
  return data as T;
}

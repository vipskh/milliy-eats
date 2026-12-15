/**
 * Runtime configuration for backend + third-party providers.
 *
 * Everything defaults to `mock` so the app is fully demoable offline. When the real providers
 * are chosen, set the matching `EXPO_PUBLIC_*` variables (documented key-by-key in `.env`) and
 * implement the adapter next to the mock in `src/services/<area>.ts`.
 *
 * Expo only inlines `process.env.EXPO_PUBLIC_*` when it is read with static dot access, so every
 * variable is read explicitly here.
 */
export type ProviderMode = 'mock' | 'server';

export const config = {
  /** Milliy API base URL (the `server/` package). Empty → mock mode. */
  apiUrl: (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, ''),
  /** The taxi server (taxi-server/). Set → phone sign-in, car models and rides go through it; empty → the offline demo. */
  taxiUrl: (process.env.EXPO_PUBLIC_TAXI_URL ?? '').replace(/\/+$/, ''),
  maps: (process.env.EXPO_PUBLIC_MAPS_PROVIDER || 'mock') as 'mock' | 'google',
  payments: (process.env.EXPO_PUBLIC_PAYMENTS_PROVIDER || 'mock') as 'mock' | 'stripe',
  /** Firebase reads its project from GoogleService-Info.plist / google-services.json (see app.config.js). */
  auth: (process.env.EXPO_PUBLIC_AUTH_PROVIDER || 'mock') as 'mock' | 'server' | 'firebase',
  /** Milliy Assistant: Claude through the server when available (`auto`), or always on-device. */
  assistant: (process.env.EXPO_PUBLIC_ASSISTANT || 'auto') as 'auto' | 'offline',

  // Publishable / client keys only — never put secrets in the app.
  stripePublishableKey: process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '',
  stripeMerchantId: process.env.EXPO_PUBLIC_STRIPE_MERCHANT_ID ?? '',
  googleMapsApiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? '',
  /** The free Yandex Maps JavaScript API key: with it the map where a spot is chosen (pickup pin, drop-off on the map) is Yandex's. */
  yandexMapsKey: process.env.EXPO_PUBLIC_YANDEX_MAPS_KEY ?? '',
} as const;

// PARTIAL: line 29 of the video is `export const useSe...` (typing `useServer`); the clip cuts away to auth.ts here.

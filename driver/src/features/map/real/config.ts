/** The API's /route address (OSRM on real roads), ending with a slash. Override with EXPO_PUBLIC_ROUTE_BASE. */
export const ROUTE_BASE = process.env.EXPO_PUBLIC_ROUTE_BASE ?? 'https://xurmo-delivery-api.xurmo-web.workers.dev/route/';

/** Where the taxi starts when it is sent to the pickup: a little over a kilometre away (the route snaps it to a road). */
export const DRIVER_START: [number, number] = [69.2745, 41.3025];

/** The address the map pages are opened as (they live in the app, so they are given one): a domain of ours. The Yandex key's "HTTP Referer" restriction must name the same one. */
export const MAP_ORIGIN = process.env.EXPO_PUBLIC_MAP_ORIGIN ?? 'https://xurmo.me/';

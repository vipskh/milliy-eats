# Milliy Eats

Database Systems and Application Development (Fall 2026), final project.
Sardor Xudaybergenov, student ID 250347, group CS2-25 (solo project).

Restaurant ordering with courier delivery, kept in one relational database. Milliy Eats is part of Milliy, a Tashkent app
that also has a taxi: the customer orders in Milliy Go, the restaurant accepts and cooks in Milliy Biznes, and a Milliy
courier (the Driver app) carries the order. The final report describes the design in full; this repository is the code.

Live system: https://taxi-server.xurmo-web.workers.dev (admin page for Eats: `/admin/eats`)

## What is where

| Folder | What | Technology |
|---|---|---|
| `server/` | **Back end**: the REST API, all prices and rules, the Eats admin page | Cloudflare Workers (JavaScript), Cloudflare D1 (SQLite) |
| `server/migrations/` | **Database schema**: 56 migrations, applied in order (Eats: `0041`–`0046`) | SQL (SQLite) |
| `server/scripts/seed-eats.sql` | **Sample data**: restaurants, cuisines, menus, sizes and extras, offers | SQL |
| `server/test/` | End-to-end tests against a fresh local database (`eats-e2e.mjs` is the Eats part) | Node.js |
| `go/` | **Front end, customer**: Milliy Go (taxi + Eats) | React Native (Expo), TypeScript |
| `biznes/` | **Front end, restaurant**: Milliy Biznes (orders, menu, hours, subscription) | React Native (Expo), TypeScript |
| `driver/` | **Front end, courier / driver**: Milliy Driver | React Native (Expo), TypeScript |
| `admin/` | **Front end, administrator** app | React Native (Expo), TypeScript |

### The Eats tables (15)

`eats_restaurants`, `eats_cuisines`, `eats_restaurant_cuisines`, `eats_sections`, `eats_items`, `eats_item_options`,
`eats_photos`, `eats_offers`, `eats_orders`, `eats_order_items`, `eats_order_events`, `eats_reviews`, `eats_favourites`,
`eats_addresses`, `eats_wallet_entries`, plus the shared `users`, `otp_codes` and `settings`.

The main Eats code: `server/src/eats.js` (customer API: list, menu, quote, order, cancel), `server/src/eats-owner.js` and
`server/src/eats-admin.js` (restaurant and admin API), `server/src/eats-courier.js` (an order that is READY becomes a
courier trip), `server/src/eatssub.js` (restaurant subscription).

## Run it on your machine

Needs Node.js 22 or newer. Everything runs locally: wrangler starts the Worker and a local SQLite copy of D1.

```
cd server
npm install wrangler
npx wrangler d1 migrations apply taxi-db --local          # the schema
npx wrangler d1 execute taxi-db --local --file scripts/seed-eats.sql   # the sample data
npx wrangler dev -c wrangler.jsonc -c wrangler.live.jsonc --local --port 8789
```

Then the API is at http://127.0.0.1:8789 (for example `GET /health`). Sign-in codes are returned in the response in local
mode (`dev_code`), so no SMS is needed.

### Tests

```
cd server
node test/eats-e2e.mjs     # Eats: 198 checks (orders, prices, duplicate taps, statuses, couriers, subscription)
node test/e2e.mjs          # taxi and the shared parts: 658 checks
```

Each run makes a fresh database, applies every migration, loads the sample data and walks through the system over HTTP.

### The apps

```
cd go            # or biznes, driver, admin
npm install
npx expo start
```

## Not in this repository (on purpose)

Secrets and machine-specific files are left out: `.env` / `.dev.vars` (API keys: Yandex MapKit, Gemini, SMS, Click),
`google-services.json` (Firebase), the Android signing keys, the production `wrangler.production.jsonc`, `node_modules`
and the Android build folders. The apps and the server run without them; maps, push and SMS then stay off.

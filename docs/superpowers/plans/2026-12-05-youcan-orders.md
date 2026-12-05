# YouCan Orders Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A LandPro user connects their YouCan store from Settings, and that store's orders (last 30 days, then every new one) appear in Commandes as normal LandPro orders.

**Architecture:** OAuth authorization-code flow from LandPro to YouCan (app "LandPro", not embedded). Tokens are stored encrypted per workspace in a new `youcan_connections` table. Each connection subscribes to YouCan webhooks at a per-connection URL; webhook deliveries and a Vercel cron (30-day backfill + token refresh) both feed one importer that turns a YouCan order into one lead + one LandPro order per product line, with `youcan_orders` guaranteeing each YouCan order is imported once.

**Tech Stack:** Next.js 16 App Router route handlers, TypeScript, Supabase (service key via `adminDb()`), Vitest, Vercel cron.

**Spec:** No separate spec document. The decisions are in "Decisions" below (made with the user on 2026-12-05). YouCan API reference: https://docs.youcan.shop/llms.txt (OAuth: `store-admin/introduction/oauth.md`, orders: `store-admin/orders/listing.md` and `get.md`, webhooks: `store-admin/resthooks/overview.md` and `subscribe.md`).

## Decisions

- A YouCan order with N products becomes N LandPro orders (one per product line), all linked to one lead, like shop carts.
- A YouCan product is created as a LandPro product the first time it appears, then reused (`youcan_products` link table).
- After import LandPro owns confirmation and shipping. A later YouCan update only matters if the order was cancelled in YouCan: then the LandPro orders that are still `PENDING` are cancelled.
- On connect, orders from the last 30 days are imported.
- UI: a "YouCan" card in Settings (`app/settings/page.tsx`), in that page's existing markup and CSS classes. No `components/ui` folder exists; do not create one.
- Tested on the live store DOUZAN through a Vercel preview.

## Global Constraints

- Every dashboard route: `authContext(req)` then `.eq("workspace_id", workspaceId)` on every read and write (README "Sécurité").
- Every `catch`: `reportError(e, "api/<route>")` and respond with `publicMessage(e)`.
- Secrets at rest: `encryptIntegrationSecret` / `decryptIntegrationSecret` from `lib/integration-secrets.ts`. Tokens never leave the server and are never returned by any API.
- Env vars: `YOUCAN_CLIENT_ID`, `YOUCAN_CLIENT_SECRET`, `YOUCAN_REDIRECT_URI` (default `https://landpro.online/api/youcan/callback`). Webhook URLs are built from the origin of `YOUCAN_REDIRECT_URI`.
- YouCan endpoints: authorize `https://seller-area.youcan.shop/admin/oauth/authorize`, token `https://api.youcan.shop/oauth/token`, API base `https://api.youcan.shop`.
- Scopes requested: `read-orders`, `read-rest-hooks`, `edit-rest-hooks`, `delete-rest-hooks`.
- Webhook topics: `order.created`, `order.updated`.
- Currency stored as the YouCan order's `currency` (stores are MAD); phone normalised with the same rule as `app/api/external-orders/route.ts` `e164()`.
- User-facing text in French, matching the rest of the dashboard.
- Do not run `npm run build`. Do not commit or push unless the user asks; the "Checkpoint" steps below are where a commit would go if the user approves one.
- Migrations follow the repo convention: one SQL file in `supabase/migrations/`, run by hand in the Supabase SQL editor, ending with `notify pgrst, 'reload schema';`.

## Review Focus

- A YouCan order with no customer phone: skipped (leads require `phone_e164`), recorded in `youcan_orders` with `status = 'skipped'` and `reason = 'no_phone'`, never crashes the batch. Test in Task 4.
- The same order arriving twice (webhook retry, webhook + backfill overlap): imported once. Test in Task 5.
- Workspace at its monthly order limit: order recorded as `skipped` with `reason = 'quota'`, no lead or order created. Test in Task 5.
- A webhook with a wrong or missing `X-YOUCAN-SIGNATURE`, or for a disconnected connection: 401 / 410, nothing imported. Test in Task 7.
- An expired access token during sync: refreshed once with the refresh token, then the call retried; a failed refresh marks the connection `needs_reconnect`. Test in Task 3.

---

### Task 0: Branch and fake DB support

**Files:**
- Modify: `tests/helpers/fake-db.ts`
- Test: `tests/fake-db.test.ts`

**Interfaces:**
- Produces: `fakeDb(tables, { unique?: Record<string, string[]> })` whose query chain also supports `insert(row | row[])` (assigns `id` when missing; returns `{ error: { code: "23505" } }` when a row repeats the columns listed in `unique[table]`), `upsert`, `in(col, values)`, `gte(col, value)`, `lt(col, value)`, `order()`, `limit()` and `select(cols, { count: "exact", head: true })` returning `{ count }`. Existing tests keep passing.

- [ ] **Step 1:** `git checkout -b feat/youcan-orders`
- [ ] **Step 2: Write the failing tests** in `tests/fake-db.test.ts`: `insert` adds a row with an id and `.select().single()` returns it; inserting the same `(workspace_id, youcan_order_id)` twice with `unique: { youcan_orders: ["workspace_id", "youcan_order_id"] }` returns `error.code === "23505"` the second time; `gte("created_at", x)` with `select("id", { count: "exact", head: true })` returns the right `count`.
- [ ] **Step 3:** Run `npx vitest run tests/fake-db.test.ts`. Expected: FAIL (`insert is not a function`).
- [ ] **Step 4:** Extend `tests/helpers/fake-db.ts`.
- [ ] **Step 5:** Run `npx vitest run`. Expected: all tests PASS, including the existing ones.

### Task 1: Database migration

**Files:**
- Create: `supabase/migrations/20261205120000_youcan.sql`
- Modify: `supabase/schema.md` (append the three tables)

**Interfaces:**
- Produces tables used by every later task:
  - `youcan_connections`: `id uuid pk`, `workspace_id uuid not null unique → workspaces(id) on delete cascade`, `store_id text`, `store_slug text`, `access_token_enc text`, `refresh_token_enc text`, `token_expires_at timestamptz`, `scopes text[]`, `hook_ids jsonb not null default '[]'`, `status text not null default 'connected'` (check in `connected`, `importing`, `needs_reconnect`, `disconnected`), `backfill_since timestamptz`, `backfill_page int not null default 1`, `last_synced_at timestamptz`, `last_error text`, `imported_count int not null default 0`, `skipped_count int not null default 0`, `created_at`, `updated_at`.
  - `youcan_orders`: `id uuid pk`, `workspace_id uuid not null`, `connection_id uuid not null → youcan_connections(id) on delete cascade`, `youcan_order_id text not null`, `youcan_ref text`, `lead_id uuid`, `order_ids uuid[] not null default '{}'`, `status text not null` (check in `imported`, `skipped`, `cancelled`), `reason text`, `youcan_updated_at timestamptz`, `created_at`, `unique (workspace_id, youcan_order_id)`.
  - `youcan_products`: `workspace_id uuid not null`, `youcan_product_id text not null`, `product_id uuid not null → products(id) on delete cascade`, `primary key (workspace_id, youcan_product_id)`.
  - RLS enabled on all three with no policies (server-only, like `sourcing_*`).

- [ ] **Step 1:** Write the migration with a French header comment in the style of `20261021170000_sourcing.sql`.
- [ ] **Step 2:** Ask the user to run it in Supabase (SQL Editor). Verify with one read-only request to `/rest/v1/` (OpenAPI) that the three tables are listed.
- [ ] **Checkpoint**

### Task 2: OAuth state and webhook signature helpers

**Files:**
- Create: `lib/youcan/security.ts`
- Test: `tests/youcan-security.test.ts`

**Interfaces:**
- Produces:
  - `signState(workspaceId: string, now?: number): string` (payload `workspaceId.expiresAtMs.nonce`, HMAC-SHA256 with `YOUCAN_CLIENT_SECRET`, base64url; valid 10 minutes)
  - `readState(state: string, now?: number): { workspaceId: string } | null`
  - `isValidYouCanSignature(signature: string | null, rawBody: string, secret: string): boolean` (hex HMAC-SHA256 of the raw body, `timingSafeEqual`, false on length mismatch or null)

- [ ] **Step 1: Write the failing tests:** round trip returns the workspace id; state is `null` when tampered, when expired (`now + 11 min`), and when signed with another secret; signature valid for the exact body, invalid for the same JSON re-serialised with different spacing, invalid for `null`.
- [ ] **Step 2:** Run `npx vitest run tests/youcan-security.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement `lib/youcan/security.ts`.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Checkpoint**

### Task 3: YouCan API client with token refresh

**Files:**
- Create: `lib/youcan/client.ts`
- Test: `tests/youcan-client.test.ts`

**Interfaces:**
- Consumes: `encryptIntegrationSecret`, `decryptIntegrationSecret`.
- Produces:
  - `authorizeUrl(state: string): string` (`client_id`, `redirect_uri` from `youcanRedirectUri()`, `response_type=code`, one `scope[]=` per scope)
  - `youcanRedirectUri(): string`, `youcanWebhookUrl(connectionId: string): string` (`<origin>/api/youcan/webhook/<id>`)
  - `exchangeCode(code: string): Promise<TokenSet>` and `refreshTokens(refreshToken: string): Promise<TokenSet>` where `TokenSet = { accessToken: string; refreshToken: string | null; expiresAt: string }` (from `expires_in` seconds)
  - `youcanApi(s: any, conn: YouCanConnectionRow, path: string, init?: RequestInit): Promise<any>`: decrypts the access token; refreshes first when `token_expires_at` is within 24 h; on a `401` refreshes once and retries; saves new encrypted tokens to `youcan_connections` (filtered by `id` and `workspace_id`); if refresh fails sets `status = 'needs_reconnect'` and `last_error`, then throws `Error("youcan_reconnect_required")`.
  - `listOrders(s, conn, page: number): Promise<{ orders: any[]; totalPages: number }>` (`GET /orders?include=customer,variants,shipping&sort_field=created_at&sort_order=desc&limit=50&page=<page>`)
  - `getOrder(s, conn, id: string): Promise<any>` (`GET /orders/<id>?include=customer,variants,shipping`)
  - `subscribe(s, conn, event: string): Promise<string>` (`POST /resthooks/subscribe` with `{ event, target_url: youcanWebhookUrl(conn.id) }`, returns the subscription id)
  - `unsubscribe(s, conn, hookId: string): Promise<void>` (404 is not an error)
  - `YouCanConnectionRow` type matching Task 1's columns.

- [ ] **Step 1: Write the failing tests** with `vi.stubGlobal("fetch", ...)`: `authorizeUrl` contains the four `scope[]` values and the encoded redirect URI; `exchangeCode` posts `grant_type=authorization_code` with `client_id`, `client_secret`, `redirect_uri`, `code`; `youcanApi` on a `401` calls the token endpoint with `grant_type=refresh_token` once, retries the original request, and updates the stored tokens; when refresh returns `400`, the connection gets `status: "needs_reconnect"` and the call rejects with `youcan_reconnect_required`.
- [ ] **Step 2:** Run `npx vitest run tests/youcan-client.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `lib/youcan/client.ts`. Requests send `Authorization: Bearer <token>` and `Accept: application/json`; token requests use `application/x-www-form-urlencoded`. Non-2xx responses throw an `Error` whose message includes the status.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Checkpoint**

### Task 4: Map a YouCan order to LandPro values

**Files:**
- Create: `lib/youcan/map-order.ts`
- Test: `tests/youcan-map-order.test.ts`

**Interfaces:**
- Produces: `mapYouCanOrder(order: any): MappedOrder | { skip: "no_phone" | "no_lines" }` where
  `MappedOrder = { youcanOrderId: string; ref: string; createdAt: string; updatedAt: string; currency: string; cancelled: boolean; customer: { fullName: string; phoneRaw: string; phoneE164: string; email: string | null; city: string | null; address: string | null }; lines: { youcanProductId: string; name: string; sku: string | null; image: string | null; unitPrice: number; quantity: number; shippingPrice: number; discount: number }[] }`
  and `e164(phone: string): string` (moved from the external-orders rule).

Rules the tests pin:
- Lines come from `order.variants[]`: `youcanProductId = variant.variant.product.id`, `name = product.name` plus `" - " + variant.values.join(" / ")` when the values are not `["default"]`, `unitPrice = variant.price`, `quantity = variant.quantity`, `image = product.thumbnail`.
- The whole order's shipping (`order.shipping.price`) and discount (`max(0, sum(lines) + shipping - order.total)`) go on the first line only; other lines get 0.
- `cancelled` is true when `order.status_object.slug` is `canceled` or `cancelled`.
- Customer name: `first_name + " " + last_name` trimmed, falling back to the shipping address name, then `"Client YouCan"`. Phone: `customer.phone`, then the shipping address phone. City and address read from `order.shipping.address` when it is an object (`city`, `first_line`/`address`), else from `customer` (`city`, `address`).

- [ ] **Step 1: Write the failing tests** using the order JSON from the YouCan "Get Order" docs (fixture `tests/fixtures/youcan-order.json`, with a `customer` added): one line maps to one entry with `unitPrice 40`, `quantity 1`, `currency "MAD"`; a two-variant order gives two lines with shipping and discount only on the first; `"06 12 34 56 78"` gives `"+212612345678"`; no phone anywhere gives `{ skip: "no_phone" }`; empty `variants` gives `{ skip: "no_lines" }`; `status_object.slug: "canceled"` gives `cancelled: true`.
- [ ] **Step 2:** Run `npx vitest run tests/youcan-map-order.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `lib/youcan/map-order.ts`.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Checkpoint**

### Task 5: Importer (dedupe, products, quota, lead and orders)

**Files:**
- Create: `lib/youcan/import-order.ts`
- Create: `lib/order-quota.ts`
- Test: `tests/youcan-import.test.ts`

**Interfaces:**
- Consumes: `mapYouCanOrder`, `afterPublicOrder` (`lib/team.ts`), Task 1 tables, `fakeDb` from Task 0.
- Produces:
  - `remainingOrderQuota(s: any, workspaceId: string): Promise<number | null>` (same rules as `app/api/external-orders/route.ts`: `null` when no limit; `0` when the subscription is not `active`/`trialing`; else `order_monthly_limit` minus orders since the first of the month UTC)
  - `importYouCanOrder(s: any, conn: YouCanConnectionRow, order: any): Promise<{ result: "imported" | "duplicate" | "skipped" | "cancelled"; orderIds: string[] }>`

Behaviour:
1. Map the order. On `skip`, insert a `youcan_orders` row `status 'skipped'` with the reason (a duplicate key means already handled: return `duplicate`).
2. If a `youcan_orders` row exists for `(workspace_id, youcan_order_id)`: when the mapped order is `cancelled` and the row is `imported`, cancel it (step 6); otherwise return `duplicate`.
3. Claim the order by inserting the `youcan_orders` row first (`status 'imported'`); a `23505` error returns `duplicate`. This makes concurrent webhook + cron runs safe.
4. If `remainingOrderQuota` is not null and less than the number of lines, update the row to `skipped` / `quota` and stop.
5. For each line: find `youcan_products` for `(workspace_id, youcanProductId)`, else insert a `products` row (`name`, `slug` as in `app/api/products/route.ts` `slugify(name) + "-" + 5 digits`, `price = unitPrice`, `sku`, `currency`, `is_active true`, `image_urls` `[image]` or `[]`, `features/benefits/specifications` empty) and the link. Insert one `leads` row (`status 'NEW'`, `offer_snapshot { source: "youcan", youcan_order_id, ref }`, `quantity`, `unit_price`, `total_price` of the whole order, `notes "Commande YouCan #<ref>"`), then one `orders` row per line (`carrier_payload { source: "youcan", youcan_order_id, ref }`, `shipment_status 'PENDING'`, `payment_method 'COD'`, subtotal/total per line), then one `order_status_history` row per order (`source 'YOUCAN'`, `status 'CREATED'`, `note "Importée de YouCan #<ref>"`). Update the `youcan_orders` row with `lead_id` and `order_ids`, increment `imported_count`, then `await afterPublicOrder(s, id)` for each order.
6. Cancel: for linked orders still `PENDING`, set `shipment_status 'CANCELLED'`, add history `status 'CANCELLED'`, `source 'YOUCAN'`, `note "Annulée dans YouCan"`; set the lead `status 'CANCELLED'`; set the `youcan_orders` row `status 'cancelled'`. Every write filtered by `workspace_id`.

- [ ] **Step 1: Write the failing tests** (mock `../lib/team` `afterPublicOrder`): a two-line order creates 1 lead, 2 orders, 2 history rows, 2 products and 2 links, all with the connection's `workspace_id`; importing it again returns `duplicate` and creates nothing; an order whose product already has a link reuses that `product_id`; quota 1 with a two-line order returns `skipped` and the row has `reason "quota"`; an order with no phone returns `skipped` with `reason "no_phone"`; a cancelled update for an imported order sets its `PENDING` orders to `CANCELLED` and leaves a `DELIVERED` one unchanged.
- [ ] **Step 2:** Run `npx vitest run tests/youcan-import.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement both files.
- [ ] **Step 4:** Run `npx vitest run`. Expected: all PASS.
- [ ] **Checkpoint**

### Task 6: Connect, callback, status and disconnect routes

**Files:**
- Create: `app/api/youcan/route.ts` (`GET` status, `DELETE` disconnect)
- Create: `app/api/youcan/connect/route.ts` (`GET`)
- Create: `app/api/youcan/callback/route.ts` (`GET`)
- Test: `tests/youcan-routes.test.ts`

**Interfaces:**
- Consumes: Tasks 2 and 3.
- Produces:
  - `GET /api/youcan` returns `{ connection: null | { status, store_slug, last_synced_at, last_error, imported_count, skipped_count, created_at } }`. Never returns tokens.
  - `GET /api/youcan/connect` responds `302` to `authorizeUrl(signState(workspaceId))`.
  - `GET /api/youcan/callback?code&state` (or `?error=access_denied`): `readState` must return the same `workspaceId` as `authContext`, else `302 /settings?youcan=error`. Then `exchangeCode`, upsert `youcan_connections` on `workspace_id` with encrypted tokens, `status 'importing'`, `backfill_since = now - 30 days`, `backfill_page 1`, `last_error null`; subscribe `order.created` and `order.updated`, store the ids in `hook_ids`; `302 /settings?youcan=connected`. `access_denied` redirects to `/settings?youcan=denied`.
  - `DELETE /api/youcan`: unsubscribe every id in `hook_ids` (errors ignored), then set `status 'disconnected'`, clear both token columns and `hook_ids`. Imported orders stay.

- [ ] **Step 1: Write the failing tests** (mock `authContext` as in `tests/products-security.test.ts`, stub `fetch`): `GET /api/youcan` for workspace B never returns workspace A's connection and never includes `access_token_enc`; callback with a state signed for workspace A while logged into B redirects to `?youcan=error` and makes no token request; a valid callback stores encrypted tokens (not equal to the raw token), `status "importing"` and two hook ids; `DELETE` calls the unsubscribe endpoint for each hook id and clears the tokens.
- [ ] **Step 2:** Run `npx vitest run tests/youcan-routes.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the three route files.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Checkpoint**

### Task 7: Webhook receiver

**Files:**
- Create: `app/api/youcan/webhook/[id]/route.ts` (`POST`)
- Modify: `proxy.ts` (public `POST` for paths starting `/api/youcan/webhook/`)
- Modify: `tests/proxy.test.ts` (add the path to the public list)
- Test: `tests/youcan-webhook.test.ts`

**Interfaces:**
- Consumes: `isValidYouCanSignature`, `getOrder`, `importYouCanOrder`.
- Produces: `POST /api/youcan/webhook/<connectionId>`:
  - Read the raw body with `req.text()`. Invalid signature returns `401`.
  - Unknown connection, or `status 'disconnected'`, returns `410` (YouCan then deactivates that subscription).
  - When `data.store_id` is present and the connection has no `store_id`, save it; when it differs from the saved one, return `401`.
  - Topics `order.created` / `order.updated`: respond `200 { ok: true }` immediately and run `getOrder` then `importYouCanOrder` inside `after()` from `next/server` (the pattern in `app/api/store-order/route.ts`); errors go to `reportError(e, "api/youcan/webhook")`. Other topics: `200` and ignore.

- [ ] **Step 1: Write the failing tests:** bad signature gives `401` and no import; disconnected connection gives `410`; a valid `order.created` gives `200` and calls `importYouCanOrder` once with the fetched order; a mismatched `store_id` gives `401`; `proxy.test.ts` treats `POST /api/youcan/webhook/abc` as public.
- [ ] **Step 2:** Run `npx vitest run tests/youcan-webhook.test.ts tests/proxy.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the route and the `proxy.ts` line.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Checkpoint**

### Task 8: Backfill and refresh cron

**Files:**
- Create: `app/api/cron/youcan-sync/route.ts` (`GET`, `maxDuration = 60`)
- Modify: `vercel.json` (add `{ "path": "/api/cron/youcan-sync", "schedule": "*/10 * * * *" }`)
- Modify: `proxy.ts` and `tests/proxy.test.ts` (public like the other cron paths)
- Test: `tests/youcan-cron.test.ts`

**Interfaces:**
- Consumes: `listOrders`, `importYouCanOrder`, `youcanApi` (refresh path).
- Produces: `GET /api/cron/youcan-sync` with the same `CRON_SECRET` check as `app/api/cron/ozon-sync/route.ts`:
  1. Up to 5 connections with `status 'importing'`: fetch `backfill_page`; import each order whose `created_at >= backfill_since`; when a page has an older order or `page >= totalPages`, set `status 'connected'`, else `backfill_page + 1`. Set `last_synced_at`. A failure sets `last_error` and leaves the page unchanged so the next run retries.
  2. Connections with `status 'connected'` and `token_expires_at` within 2 days: refresh tokens.
  - Returns `{ ok: true, imported, skipped, connections }`.

- [ ] **Step 1: Write the failing tests:** without the bearer secret returns `401`; a connection on page 1 with 2 recent orders and `totalPages 3` imports 2 and moves to page 2; a page with one order older than `backfill_since` imports only the recent ones and sets `status "connected"`; `proxy.test.ts` treats `GET /api/cron/youcan-sync` as public.
- [ ] **Step 2:** Run `npx vitest run tests/youcan-cron.test.ts tests/proxy.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the route, `vercel.json` entry and `proxy.ts` line.
- [ ] **Step 4:** Run `npx vitest run`, `npm run typecheck`, `npm run lint`, `npm run format:check`. Expected: all pass.
- [ ] **Checkpoint**

### Task 9: Settings card

**Files:**
- Modify: `app/settings/page.tsx` (new `settings-card` section after "Intégrations du workspace")

**Interfaces:**
- Consumes: `GET /api/youcan`, `GET /api/youcan/connect`, `DELETE /api/youcan`.
- Produces a card "YouCan" with:
  - Not connected or `disconnected`: text "Recevez automatiquement les commandes de votre boutique YouCan dans Commandes." and a link styled `settings-save` to `/api/youcan/connect` labelled "Connecter YouCan".
  - `importing`: "Import des commandes des 30 derniers jours en cours…" plus the counts.
  - `connected`: "Connectée" with store slug when known, "<imported_count> commandes importées", "<skipped_count> ignorées" when above 0, last sync time (`fr-MA`, `Africa/Casablanca`), and a "Déconnecter" button calling `DELETE /api/youcan` after a confirmation, then reloading.
  - `needs_reconnect`: "La connexion a expiré" and the "Reconnecter YouCan" link to `/api/youcan/connect`.
  - The `?youcan=connected|denied|error` query shows a one-line message at the top of the card ("Boutique YouCan connectée", "Connexion annulée", "La connexion a échoué, réessayez").

- [ ] **Step 1:** Implement the card with the page's existing classes (`settings-card`, `settings-save`, `small`). No new CSS unless a status badge needs a colour; then add it to `app/globals.css`.
- [ ] **Step 2:** Run `npm run typecheck` and `npm run lint`. Expected: pass.
- [ ] **Checkpoint**

### Task 10: End-to-end test on DOUZAN (with the user)

- [ ] **Step 1:** Add `YOUCAN_REDIRECT_URI` to `.env.example` next to the other YouCan variables.
- [ ] **Step 2:** Ask the user's OK to push `feat/youcan-orders`. After Vercel builds the preview, ask the user to set `YOUCAN_CLIENT_ID`, `YOUCAN_CLIENT_SECRET`, `YOUCAN_REDIRECT_URI=<preview origin>/api/youcan/callback` and `CRON_SECRET` on the preview environment, and add that callback to the YouCan app's Allowed redirect URLs (Browser 3, Partner Dashboard, app `landpro`, Overview).
- [ ] **Step 3:** User clicks "Connecter YouCan" on the preview and approves on DOUZAN. Expected: redirect to `/settings?youcan=connected`, card shows "Import… en cours".
- [ ] **Step 4:** Trigger the cron once (`curl` with the preview's `CRON_SECRET`). Expected: DOUZAN orders from the last 30 days appear in Commandes, one per product, with history "Importée de YouCan #<ref>".
- [ ] **Step 5:** Compare one real order JSON against `mapYouCanOrder` (customer phone, city, address, status slug). Fix the mapping and its fixture if any field differs from the docs.
- [ ] **Step 6:** Place or wait for a new DOUZAN order. Expected: it appears in Commandes within a minute; the Partner Dashboard Webhooks tab shows a `200` delivery.
- [ ] **Step 7:** Disconnect from Settings. Expected: YouCan subscriptions removed (Partner Dashboard, Webhooks, Subscriptions), imported orders still in Commandes.

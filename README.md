# KidStorePeru — Frontend

Admin dashboard for the KidStorePeru Fortnite gifting shop. Operators log in,
connect Fortnite (Epic) accounts, browse the live item shop and send gifts;
admins also manage users and see every account and transaction.

## Stack

- React 18 + Vite 6, TypeScript (strict)
- React Router 7
- axios (one shared instance in `src/lib/api.ts`)
- Tailwind for a few utilities; most styling is inline
- framer-motion, lucide-react

## Running locally

```bash
npm install
npm run dev            # http://localhost:3000
```

Point it at a backend by creating `.env.local`:

```
VITE_API_URL=http://localhost:8080
```

The committed `.env` already targets the production backend.

## Sending gifts

- **Orders of several items**: the ＋ on a shop item adds it to the order (bar at
  the bottom); "Enviar N regalos" sends them all to one customer, one by one,
  with each item's result, and ends with one receipt picture of everything that
  was sent (copy or download). Items that failed stay in the order.
- **The receipt picture** is what the customer gets as proof, so it joins what
  used to be two images: the top repeats the game's "¡REGALO ENVIADO!" screen
  (blue band, the same wording, the sending account in the corner, the order
  number where the game has its button) and below it come the items, who they
  went to and when. The game screen is drawn by the web, not captured, because
  gifts sent through Epic's API never show it. The preview in the window is the
  same picture that is copied or downloaded (`src/lib/receiptImage.ts`).
- **Who sends**: "Envío automático" lets the backend pick, for each item, an
  account the customer added 48 h ago with a free slot and enough pavos (the
  preview shows the plan, built in `src/lib/orderPlan.ts`); "Elegir cuenta"
  sends everything from the selected account.
- **Comprobador** (`/checker`): which accounts a customer has added, which can
  gift now, how long the others still have to wait for the 48 h, requests not
  accepted (full accounts), and which accounts to ask them to add.
- **Scheduled sends**: when no account can gift the customer yet (friends for
  less than 48 h, no free slot, not enough pavos), the send window offers
  "Programar envío": the backend keeps the order and sends each item by itself
  as soon as an account can. Items that leave the shop before that are left out
  (the shop's `outDate` is sent as the item's expiry). **Programados**
  (`/scheduled`) lists them by order (waiting, to review, finished) with
  "Intentar ahora", "Reintentar", "Cancelar" and the receipt of what went out;
  every page shows a toast (and optionally a desktop notification) when one is
  sent or fails, plus a red banner while any failed one needs a look.

## Customers, workers and sales reports

- **Clientes** (`/customers`): everyone who received a gift, with soles spent,
  gifts, last purchase, scheduled orders and a team note. The profile
  (`/customers/:id`) shows everything sent to them (with which account and which
  worker), the shop accounts they have added (and the ones they have not), their
  scheduled orders, and buttons to check their accounts or send them a gift.
- **Who sent each gift**: every gift sent from the web records the logged-in
  user, shown as "Enviado por" in the history (with a filter). Gifts from
  before this existed say "Sin registro".
- **Reportes** (`/reports`): sales in soles for today, yesterday, 7/30 days, this
  or last month or any dates, by day/week/month (Lima time), compared with the
  previous period, with totals per worker, per Fortnite account, best customers
  and best-selling items. "Exportar a Excel" downloads an .xlsx (built in the
  browser by `src/lib/xlsx.ts`, no library) with every sale plus the summaries.

## Disconnected accounts

`AccountAlertsProvider` (`src/components/accounts/AccountAlerts.tsx`) checks the
accounts every minute on every page (also in a background tab). When Epic
disconnects one (`needsRelink` from the API) there is a red banner on top of
every page with a "Vincular de nuevo" button per account, a badge in the menu,
"(⚠ n)" in the tab title, and optional desktop notifications.

## Prices in soles

Every shop item, the gift confirmation, the history and the dashboard show the
price in soles (S/) next to the V-Bucks price. **Every 100 pavos cost S/ 1.30.**
The rate lives in one place, [`src/lib/pricing.ts`](src/lib/pricing.ts); to
change it without editing code set a build variable (Railway → Variables):

```
VITE_SOLES_PER_100_PAVOS=1.50
```

Prices are computed in whole céntimos and rounded to the nearest one per gift
(e.g. 500 pavos → S/ 6.50, 75 pavos → S/ 0.98); totals add the per-gift prices.
Every gift now stores the price it was sold at, so changing the rate does not
change past sales; gifts sent before prices were stored use today's rate (the
history and the reports say so).

## Scripts

| Script | What |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | `tsc --noEmit` then `vite build` → `dist/` |
| `npm run typecheck` | type check only |
| `npm run lint` | ESLint over js/jsx/ts/tsx |

## Structure

```
src/lib/api.ts        shared axios instance: attaches the JWT, logs out on 401, 45 s timeout
src/lib/pricing.ts    soles price list (S/ 1.30 per 100 pavos)
src/App.tsx           routing, session check, admin gating
src/pages/            one file per screen
src/components/        UI, grouped by feature
src/hooks/            usePageTitle, usePolling (refresh while the tab is visible), useNow, useEscapeKey, useMediaQuery
src/lib/friendcheck.ts  POST /friendcheck client; orderPlan.ts plans who sends each item
src/lib/scheduled.ts  scheduled orders API and helpers; customers.ts, reports.ts the same for /customers and /reports
src/lib/xlsx.ts       minimal .xlsx writer (zip + SpreadsheetML) used by the Excel export
src/lib/receiptImage.ts  draws the receipt picture (game banner + items + details) on a canvas
src/components/theme/  dark/light via CSS variables + localStorage
```

Auth: `POST /loginform` returns a JWT that is stored in the `session` cookie
(`secure` only over HTTPS, 1-day expiry). Every request carries it as
`Authorization: Bearer <jwt>`; a 401 clears the cookie and redirects to login.

## Deployment

Deployed on Railway with Railpack: it runs `npm ci` + `npm run build` and
serves the static `dist/` output. Set `VITE_API_URL` as a build variable if it
should differ from the committed `.env`.

# Basic E-Commerce Web Application (EPMEDUAI-2671)

A small shopping site: sign up, log in, browse products by category, add to a cart and manage the cart.
It has no checkout, order or payment features by design (FR-033). The brand name is a **working placeholder**
(`BRAND_NAME` in `shared/src/brand.ts`); change it in that one file and rebuild when the real name is known.

Stack: TypeScript, React (Vite), Express 5, PostgreSQL. npm workspaces: `shared`, `server`, `client`, `e2e`.

## Requirements
- Node.js 22.22.2 or newer (`.nvmrc` pins the Active LTS major, 24). Developed and tested on Node 26.
- A PostgreSQL database for running the app and for the DB-backed tests.

## Configuration (environment variable names only)
`.env.example` lists every variable with obviously fake placeholders. Set the real values in your shell or process
manager (or a local, git-ignored file). Never commit real values.

| Name | Required | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | yes | none | PostgreSQL connection string (app, `db:migrate`, `db:seed`) |
| `PORT` | no | `3000` | Server port |
| `NODE_ENV` | no | `development` | `production` turns on the `Secure` cookie flag |
| `APP_ORIGIN` | production | `http://localhost:5173` | The exact browser origin. Mutating requests must send it as `Origin` |
| `LOG_LEVEL` | no | `info` | pino level |
| `TRUST_PROXY` | no | off | Integer number of trusted proxy hops, so rate limits see real client IPs. `true` is rejected |
| `SERVE_CLIENT` | no | `auto` | `auto` serves `client/dist` if built, `true` requires it, `false` is API only |
| `TEST_DATABASE_URL` | tests | none | Test database. The database name **must end in `_test`** or the helper refuses it |
| `POSTGRES_PASSWORD` | compose | none | Used by `docker-compose.yml` only (no committed default) |

## Install, build and run
```bash
npm install
npm run build            # builds shared, then server, then client (this order matters)
npm run db:migrate       # needs DATABASE_URL
npm run db:seed          # 5 categories, 5 fictional products each (safe to repeat)
npm run dev:server       # API on PORT (default 3000)
npm run dev:client       # Vite on 5173, proxies /api to the server
```
For a production-style run: build, set `NODE_ENV=production`, `APP_ORIGIN` and `DATABASE_URL`, then run
`npm run start -w server`. It serves `client/dist` and the API from one origin, so put HTTPS in front of it.

## Database for development and tests
Use an existing PostgreSQL, or start one with Docker:
```bash
export POSTGRES_PASSWORD=<choose a local password>   # never committed
docker compose up -d db
```
Then point `DATABASE_URL` at the `shop` database, and `TEST_DATABASE_URL` at a separate, empty database whose name
ends in `_test` (for example `shop_test`; create it first). Migrations run automatically for tests (Vitest global
setup and the Playwright global setup). For the app itself, run `npm run db:migrate` and `npm run db:seed`.

## Tests
```bash
npm test                 # shared, server and client unit tests, plus the secret scan
npm run lint             # eslint and prettier
```
- **No database needed:** shared schemas, config, logger, password hashing, middleware, services, full HTTP flows over in-memory repositories, the client, and the secret scan.
- **Database needed (`TEST_DATABASE_URL`):** `server/test/integration/*.db.test.ts`. If the variable is missing these suites are **skipped and must be reported as Not Run, never as passed**.
- **End to end:** run `npx playwright install chromium`, then `npm run build` and `npm run test:e2e`. It needs `TEST_DATABASE_URL`; without it the run cannot start and is reported **Not Run**.

The E2E global setup migrates, **empties**, seeds and loads fixtures into the `_test` database, which is why the name guard exists.
There is deliberately no setting to shorten the 1-hour session; expiry is tested by moving `expires_at` into the past with the `expireSession` test helper.

## Notes
- Session lifetime is a fixed 1 hour from login (no sliding renewal). After it, the next request returns 401 and the UI shows "Your session has expired. Please log in again."
- Login and sign-up are rate limited per IP. The counters are **in memory, per process** (they reset on restart and are not shared between instances). Use a shared store before running several instances.
- Product images are original SVG illustrations (`client/public/images/README.md`); product names are fictional.
- Money is stored as integer paise and shown as INR.

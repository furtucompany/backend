# Furtu API

The backend for **Furtu Trading** (Ethiopian coffee, tea and food export and import). One API serves both Furtu frontends:

| Repo | What | Talks to the API |
|---|---|---|
| [furtuweb](https://github.com/furtucompany/furtuweb) | Public website | Server-side reads (cached, refreshed on change), browser enquiry and newsletter forms, error reports |
| [admin](https://github.com/furtucompany/admin) | Staff dashboard | Everything under `/v1/auth` and `/v1/admin`, with a session cookie |

This repo owns:
- the database: schema, migrations and seed data
- every write: products, website content, lists, enquiries, subscribers and settings
- staff sign-in, two-step login and roles (administrator / editor)
- photo uploads to the bucket
- email: enquiry alerts, replies to buyers, the automatic confirmation

## Stack

| | |
|---|---|
| Runtime | Node.js 22.12+ (24 in Docker), TypeScript, ESM |
| HTTP | [Hono](https://hono.dev) 4 with `@hono/zod-openapi`. Every route is validated with Zod and listed in the OpenAPI document |
| Database | PostgreSQL 17, Drizzle ORM 0.45, SQL migrations in `src/db/migrations` |
| Auth | bcrypt passwords, signed session cookie (jose) with a session version for "sign out everywhere", TOTP two-step login with recovery codes |
| Storage | S3 API, uploads go through the API (file type checked). RustFS locally, AletCloud object storage in production |
| Email | Nodemailer, SMTP set in the admin (password stored encrypted) or by environment |
| Tests | Vitest, with API tests against a real PostgreSQL database |

## Quick start

Requirements: Node.js 22.12+ and Docker.

```bash
cp .env.example .env     # set SESSION_SECRET, REVALIDATE_SECRET and SEED_ADMIN_PASSWORD
npm install
npm run setup            # Postgres + storage containers, migrations, bucket, seed data
npm run dev              # http://localhost:4100
```

- **Endpoint explorer:** http://localhost:4100/docs
- **API contract:** http://localhost:4100/openapi.json
- **Staff login:** `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env`, used through the admin app (http://localhost:5175).

Local services (docker compose project `furtu`): PostgreSQL on port 5435, RustFS (S3) on 9020 (console 9021).

## API overview

| Path | Auth | Purpose |
|---|---|---|
| `GET /health` | | Liveness and database check (200, or 503 when the database is down) |
| `GET /v1/site`, `/v1/products`, `/v1/products/{slug}`, `/v1/lists`, `/v1/settings`, `/v1/sitemap` | | Page content with defaults filled in, published products, origins / tea grades / FAQ, public contact settings, sitemap dates |
| `POST /v1/enquiries`, `/v1/subscribers` | rate limit, spam traps | Quote form and newsletter. Spam gets the normal thank-you but is not saved |
| `POST /v1/reports` | rate limit | Error reports from browsers (JSON, also as `text/plain` for `sendBeacon`) and from the website server (`Authorization: Bearer <REVALIDATE_SECRET>`) |
| `/v1/auth/*` | | Sign in (with two-step code), sign out, own account, password, two-step setup |
| `/v1/admin/*` | staff session cookie | Dashboard, products, lists, website content, media, enquiries (with replies), subscribers, exports; administrators also settings, users, email, activity and system |

**Error format** (all endpoints):

```json
{ "error": { "code": "validation_failed", "message": "Please check the highlighted fields.", "fields": { "email": "Please enter a valid email." } } }
```

Actions answer `{ "ok": true, "message": "Saved. The website is updated." }` (plus data where useful).

**CSRF:** every non-GET request under `/v1/admin` and `/v1/auth` must carry `Origin: <ADMIN_URL>`. Browsers do this on their own.

**Cache refresh:** after a change, the API posts `{ "tags": [...] }` (`products`, `content`, `settings`) to the website's `WEB_REVALIDATE_URL` with `Authorization: Bearer <REVALIDATE_SECRET>`.

### Contract for the frontends

`openapi.json` is committed. After changing a route, run `npm run openapi` and commit the result; CI fails if it is stale.

`src/content/*` (sections, blocks, fields, defaults, links, pages, visibility) defines the website's content. furtuweb keeps a copy for types and link helpers: **both copies must stay identical**. The admin builds its forms from `GET /v1/admin/content/definitions` instead of keeping a copy.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | API with reload on change |
| `npm run check` | Typecheck, lint and tests (tests need the local Postgres: `docker compose up -d --wait`) |
| `npm run build` / `start` | Bundle to `dist/` / migrate, then run the bundle (`docker-entrypoint.sh`) |
| `npm run openapi` | Regenerate `openapi.json` |
| `npm run db:generate` | Create a SQL migration after changing `src/db/schema` |
| `npm run db:migrate` / `db:seed` | Apply migrations / fill an empty database (never overwrites) |
| `npm run storage:setup` | Create the bucket and make its photos publicly readable |
| `npm run staff -- list \| add \| reset-password \| reset-two-step` | Manage logins from the command line (needs only `DATABASE_URL`) |

Tests use a separate database, `furtu_test` (created and wiped automatically; set `TEST_DATABASE_URL` to use another one whose name contains "test").

## Deploying

See [deploy/aletcloud-apps.md](deploy/aletcloud-apps.md): three AletCloud apps (`furtu-api`, `furtuweb`, `furtu-admin`), a managed PostgreSQL database and a bucket. The container migrates on every start and seeds on the first.

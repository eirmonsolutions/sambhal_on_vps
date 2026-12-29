# Sambhal

Backend and apps for **Sambhal** (sambhal.app) — everyday care for elderly parents living on
their own in India, for families who live somewhere else.

Two apps sit on top of this API:

- **Family app** — the son or daughter abroad. Reads, approves, asks, calls for help.
- **Coordinator app + desk console** — Sambhal staff in the field and the 24/7 desk.
  Everything the family reads is written from here.

This repository holds the **API, the database, the jobs and both apps**. The
contract between them is in `packages/types` and `docs/api.md`.

---

## Running it

You need Node 20+ and a PostgreSQL 16. Either works:

```bash
# everything in containers
docker compose up --build -d
docker compose exec api node apps/api/dist/db/seed.js   # demo accounts, first time only

# or against a local Postgres
cp .env.example .env          # then set DATABASE_URL
npm install
npm run db                    # optional: a local Postgres without Docker; leave it running
npm run migrate
npm run seed
npm run dev                   # http://localhost:4000/health
```

`npm run seed` creates one realistic circle so every screen has something true to
render. Sign in as any of these — with `OTP_ECHO_IN_RESPONSE=true` the code comes
back in the response, so no SMS gateway is needed in development:

| Number | Who | Role |
|---|---|---|
| `+61400111222` | Simran Kaur | owner, Melbourne |
| `+14155550133` | Gurpreet Singh | member, Los Angeles |
| `+919876500001` | Harbans Singh | elder, Ludhiana |
| `+919876500002` | Navjot Kaur | coordinator |
| `+916239007595` | Sambhal desk | 24/7 desk |

```bash
curl -s localhost:4000/auth/request-code -H 'content-type: application/json' \
  -d '{"phone_e164":"+61400111222"}'
# -> { "status": "sent", "dev_code": "482013" }

curl -s localhost:4000/auth/verify -H 'content-type: application/json' \
  -d '{"phone_e164":"+61400111222","code":"482013",
       "device":{"id":"my-laptop-01","platform":"web"}}'
```

### The apps

With the API running, start either app in another terminal. Press `w` for the
browser, or scan the QR code with a phone on the same Wi-Fi.

```bash
npm run family                # families, and the parent's own simplified screen
npm run staff                 # coordinators and the 24/7 desk
```

The role decides the screens: sign in to the family app with the elder's number
to see the Punjabi-first screen. The apps look for the API on port 4000 of the
computer running Expo; set `EXPO_PUBLIC_API_URL` to point somewhere else.

**The help buttons dial the real desk number**, even against a test server.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | API with reload on `:4000` |
| `npm run db` | Local Postgres 16 on `:5432`, data in `apps/api/var/pg` |
| `npm run family` / `npm run staff` | The apps, on `:8082` and `:8083` |
| `npm run admin-panel -- --web` | The admin website, on `:8084` |
| `npm run typecheck:apps` | Types across both apps |
| `npm run migrate` | Apply any new SQL migration |
| `npm run seed` | Add the demo circle (`-- --fresh` wipes first) |
| `npm test` | 80 tests against a real Postgres |
| `npm run typecheck` | Types across the API and shared types |
| `npm run build` | Compile to `dist/` |
| `npm run jobs` | Run the scheduler on its own |

## What is in here

```
apps/api/
  migrations/      four forward-only SQL files — the whole schema
  src/
    routes/        thin HTTP layer, every body validated with zod
    services/      business rules; the only place they live
    repos/         SQL, one file per aggregate
    jobs/          escalation, recurring tasks, report drafts, digests
    providers/     sms, push and storage behind interfaces
apps/family/       Expo app for families and the elder
apps/staff/        Expo app for coordinators and the desk
packages/app-core/ sign-in, API client and UI shared by both apps
packages/types/    zod schemas shared by the API and both apps
docs/api.md        endpoint reference
```

### Decisions worth knowing before you change anything

- **Authorisation is checked against the database, never the token.** A sibling
  removed two minutes ago loses access on their next request, not whenever their
  access token happens to expire.
- **The elder role is scoped server-side.** Money, reports, billing and the family
  feed return `403` for the elder's device. That is enforced in the API, not left
  to the UI.
- **Updates are a feed, not a join over everything.** A visit writes its own row
  *and* an update row. Corrections append and mark the original superseded —
  nothing the family has already read is silently rewritten.
- **One open incident per circle**, enforced by a partial unique index. A second
  press during an emergency joins the first one.
- **Nothing is hard-deleted.** Removing a member revokes their membership, their
  refresh tokens and their push registrations; the history stays.
- **Every response carries `server_time`,** so the apps can show an honest
  "last synced" line instead of trusting the device clock.
- **Offline writes carry an `Idempotency-Key`.** A replay returns the original
  response rather than raising a second request.

### Deliberate gaps

These are stubs with a working development implementation and a clear seam. Each
one is a decision that has not been made yet, not an oversight:

| Seam | Today | When it matters |
|---|---|---|
| `SMS_PROVIDER` | logs the code; `office` lets admins issue codes from the panel | before sign-ins without a phone call — MSG91 adapter is sketched |
| `PUSH_PROVIDER` | logs the notification | before the apps ship — FCM for both platforms |
| `STORAGE_PROVIDER` | local disk; `s3` works with any S3-compatible private bucket | when the site outgrows one server |
| Job scheduler | timers in-process | when the API runs on more than one node — the job functions already suit a queue worker |
| Rate limiter | in-process Map | same — swap for Redis, call sites do not change |
| Push registration in the apps | not wired | with the FCM adapter above |
| App icons | enlarged from a small logo | before a store listing |
| Video calls | a booking row | when the family call feature ships |

### Temporary public links

With the API running, `npm run share` builds the three web apps and prints a public link
for each (needs `winget install Cloudflare.cloudflared`). The links change on every
run and stop with the command. Demo data only: sign-in codes show on screen, so
anyone with a link can sign in as anyone. The admin link therefore asks for a
password first (`SHARE_ADMIN_PASSWORD` in `.env`, made on the first run), and the
other two links refuse admin requests.

### Admin panel

`npm run admin-panel -- --web` opens the office's website on `:8084`: add families and
staff, assign coordinators, and read every family's record. The demo admin is
`+919876500003`. For a real office, make the first admin from the command line; after
that, admins add each other from the Staff page:

```bash
npm run admin -- +919876543210 "Full Name"
# or, against the Docker API
docker compose exec api node apps/api/dist/db/make-admin.js +919876543210 "Full Name"
```

Admin access is checked in the database on every request, and opening a family's
record is written to the activity log.

### Hosting

[docs/deploy-vps.md](docs/deploy-vps.md) is the step-by-step guide for the Hostinger VPS in
Mumbai; `deploy/vps/` holds what runs there. The root `Dockerfile` builds one image holding
the API (under `/api`) and the three web apps, chosen by hostname. Nothing is tied to that
host: it needs a Postgres address and either a permanent disk or any S3-compatible bucket
(`apps/api/scripts/setup-photos.mjs` prepares one). `npm run package` makes the zip for
whoever deploys it.

In production the API refuses to start with unsafe settings (codes shown on screen or
written to the log, photos on a disk that is not named, a weak `JWT_SECRET`). Run **one** instance:
the timers and rate limits live in the process.

## Testing

```bash
npm test
```

80 tests against a real Postgres — the schema is rebuilt and reseeded per file.
They cover sign-in and token rotation, every role boundary, the family read
screens, the coordinator write path, and the full emergency sequence including
escalation when nobody picks up, the admin panel, and the live site's sign-in codes and addresses.

---

Built for Eirmon Solutions. Contact: info@sambhal.app · +91 62390 07595

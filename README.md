# SendIt

A bouldering log that shows progression: attempts, sends and flashes per grade, session over session, per gym, so a climber can see whether they are improving or slumping (five V4s one day, three the next). Logging is built for a phone at the wall: Garmin-style Start, then Fell or Sent for each attempt, two taps or fewer. Each gym keeps its own grade scale (colour tags, V-scale, 1-8 pie slices) and raw grades are never forced into one scale.

## Live

**https://sendit.shuajo.dev**

### Try the demo

Sign-in is invite-only, so reviewers do not need an account. Choose the demo on the landing page.

- The demo is **generated sample data** (about six weeks of sessions), not real users. It regenerates weekly so it never looks stale.
- It is **read-only**: the server rejects writes from the demo account.
- **Practice mode** lets you try the logging flow. It lives only in your browser memory and saves nothing, on the server or in browser storage.

## Architecture

One Cloudflare Worker serves the React app as static assets and hosts the API, backed by D1.

```mermaid
flowchart TD
    B["Browser (React SPA)"] -->|"fetch /api/*, cookie"| W["Worker fetch()"]
    B -.->|"any other path"| A["Static assets (SPA fallback to index.html)"]
    W --> R["Router (URLPattern)"]
    R --> M["Middleware: error boundary, auth (session to user), demo write guard"]
    M --> H["Handler (validated input, every query bound to user id)"]
    H --> D[("D1 (SQLite)")]
    C["Weekly cron"] -->|"regenerate demo data"| D
    G["Google OAuth (Arctic)"] <-->|"sign-in"| W
```

- Handlers take `(req, ctx)` where `ctx = { env, user, params }`. Every query on user-owned tables takes the user id as a bound parameter.
- Request bodies are checked by small hand-written validators. Errors share one shape, `{ error: { code, message } }`.
- `shared/` holds TypeScript types imported by both the Worker and the app.

## Key decisions

- **One Worker, not Pages.** Cloudflare recommends Workers for new projects; it serves the assets and the API from one deploy.
- **Few dependencies.** No Hono or Drizzle: a small router on `URLPattern` and plain SQL with wrangler D1 migrations. Runtime dependencies are React, Arctic and Chart.js.
- **Google sign-in via Arctic, own sessions.** A library owns the OAuth protocol; I own the session design (hashed tokens in D1, HttpOnly cookie, expiry and renewal). Password hashing was ruled out partly because it can exceed the free plan's CPU limit.
- **Invite-only.** An email allowlist, held as a secret, keeps a public domain from burning the free-plan quota.
- **Track problems, not grade tallies.** A flash means first attempt ever, and projects carry across sessions.
- **Progression is calculated on read** with SQL aggregation and an index, so there is one source of truth and no running totals to drift.
- **Per-gym grade scales.** Each gym has its own ordered scale with an optional V-range, leaving room for cross-gym comparison later without a schema rewrite.
- **Retry queue instead of offline mode.** Writes save directly; a small FIFO queue retries on network or server errors and drops anything the server has refused.
- **Client-generated UUIDs** make retried writes idempotent (`ON CONFLICT DO NOTHING`).
- **Chart.js used directly and lazy-loaded**, with only the bar-chart parts registered, so the progression screen costs nothing on the other screens.

## Local development

```sh
npm install
cp .dev.vars.example .dev.vars   # then fill in the Google OAuth client id and secret
npm run db:migrate:local
npm run dev:api                  # Worker and local D1 on :8787
npm run dev                      # Vite on :5173 (in a second terminal)
```

Open http://localhost:5173. Add your own Google account to `ALLOWED_EMAILS` in `.dev.vars` (comma-separated) to sign in; the demo login works without it.

```sh
npm test
npm run typecheck
```

## Deploy

Merging to `main` runs `.github/workflows/deploy.yml`: typecheck, tests, build, apply D1 migrations to the remote database, then `wrangler deploy`. Migrations run first so new code never meets an old schema. Pull requests run typecheck and tests only.

Names of what the deployment needs (values are never in the repo):

- GitHub Actions secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`
- Worker secrets: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ALLOWED_EMAILS`

## How I built this with Claude

<!-- Josh: edit before merge -->

I built SendIt with Claude as a pair. Claude asked questions, laid out options with trade-offs, and wrote most of the code. I made the product and architecture calls, reviewed every pull request, and personally checked the security-sensitive parts. Every decision and who made it is logged.

- **Design before code.** The first session was only about what I wanted and why. Claude asked how I actually climb and log, between attempts on my phone like my Garmin, and that shaped the Start, then Fell or Sent, flow.
- **Options, not answers.** For each architectural choice Claude gave two or three options and a recommendation. I picked, sometimes against the recommendation: I dropped Hono and Drizzle that Claude had proposed, and kept Arctic when Claude suggested hand-rolling OAuth.
- **A second reader for the design.** Before any code, a separate agent read the design doc as if it had to build from it alone and raised seven gaps. Claude settled four itself and marked them as its calls; the three that were mine (the demo, who can sign up, deployment) came to me.
- **Where Claude shaped the design.** It proposed per-gym grade scales after I pointed out that Philippine gyms grade differently, and it caught that password hashing can exceed the free plan's 10 ms CPU limit, which pointed us at SSO.
- **Small PRs with a journal.** Each PR has a journal entry explaining the concepts and a "what you need to review" list of things I had to check myself, such as the OAuth callback handling and the allowlist check.
- **Design direction.** I set the typeface, palette and themes. Claude mocked up screens in both themes and I asked for a pass on AI-sounding copy, which produced plain, factual UI text.

What I'd do differently: _(to be written)_

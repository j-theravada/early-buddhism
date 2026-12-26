This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

## Environment Variables

Google Analytics is loaded from `app/layout.tsx` when this variable is set:

```bash
NEXT_PUBLIC_GA_ID=G-STEXVRMHCW
```

The Vercel project also needs `NEXT_PUBLIC_GA_ID` set for Production, Preview, and Development.

Search and signed-in watch history use one libSQL database. Local development
defaults to `app/generated/gakurin.db`, which is created by:

```bash
bun run db:seed:local
bun run db:migrate:local
```

Normal builds reuse the checked-in generated talk/transcript files and skip
Google Drive transcript downloads. Refresh the generated data explicitly when
the source sheets or transcript files change:

```bash
bun run generate-talks
bun run db:seed:local
```

`bun run build` also reuses the existing local search database when its
generated-data fingerprint matches the current generated files. Force a rebuild
with:

```bash
GAKURIN_FORCE_SEARCH_DATABASE_SEED=1 bun run db:seed:build
```

Production uses Turso when these server-side variables are set in Vercel
Production:

```bash
TURSO_DATABASE_URL=libsql://...
TURSO_AUTH_TOKEN=...
```

Refresh production search tables in place. `db:seed:turso` replaces only the
named search tables in one transaction; application-owned tables such as
`user_watch_history` remain in the same durable database:

```bash
bun run generate-talks
bun run db:seed:local
GAKURIN_DATABASE_TARGET=turso \
TURSO_DATABASE_URL=libsql://... \
TURSO_AUTH_TOKEN=... \
bun run db:seed:turso
```

Do not import into a replacement Turso database or change Vercel's database URL
during a normal search refresh. Replacing the database would also replace
durable user data.

## Login

Login, account security, email verification, and password recovery use Clerk.
Authentication needs no application-owned user table.

Create a Clerk application and set these variables locally and in every Vercel
environment where login is enabled:

```bash
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_...
CLERK_SECRET_KEY=sk_...
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/login
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
```

The same Clerk application serves regular users and administrators. In the Clerk
Dashboard:

1. Keep **Access mode** open so regular users can sign up.
2. Set only subtitle administrators' private metadata to
   `{ "role": "subtitle_admin" }`.

The `/subtitle-admin` layout rejects users without the `subtitle_admin` role.
Every subtitle-management API route and Server Action must repeat the role
check; protecting the page layout alone does not protect mutations. Client UI
receives only the resulting `isSubtitleAdmin` boolean from the authenticated
`/api/subtitle-admin/access` endpoint.

### Subtitle corrections

Signed-in users can propose a correction for one SRT cue from the timeline.
Requests have only three persisted states: `pending`, `approved`, and
`rejected`. Drive conflicts and external API failures leave a request pending so
an administrator can retry it.

Approval updates the linked Google Drive SRT in place, then dispatches
`.github/workflows/generate-talks.yml`. The workflow commits the regenerated
SRT, talk data, and transcript search documents; the resulting push triggers the
normal Vercel deployment. Configure these server-side variables in Vercel:

```bash
GOOGLE_DRIVE_GCP_PROJECT_NUMBER=265711275514
GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL=gakurin-subtitle-publisher@early-buddhism-499507.iam.gserviceaccount.com
GOOGLE_DRIVE_WORKLOAD_IDENTITY_POOL_ID=vercel
GOOGLE_DRIVE_WORKLOAD_IDENTITY_POOL_PROVIDER_ID=vercel
GITHUB_ACTIONS_TOKEN=github_pat_...

# Optional overrides; these defaults are normally correct.
GITHUB_REPOSITORY=j-theravada/early-buddhism
GITHUB_GENERATED_DATA_REF=main
```

Vercel Team OIDC authenticates the production Function through Google Cloud
Workload Identity Federation, so no persistent Google private key is stored.
Grant only these Vercel subjects the Workload Identity User role on the service
account:

```text
owner:jtba-digital:project:gakurin:environment:production
owner:jtba-digital:project:gakurin:environment:development
```

Add that service account to the shared Drive containing the SRT files as a
content manager. The GitHub fine-grained token needs Actions write access for
this repository so it can dispatch the refresh workflow; store it only in
server-side environment variables.

For local development, link the checkout to the same Vercel project and pull
the Development environment separately from the Clerk settings in `.env.local`.
This creates an ignored `.env.development.local` containing a short-lived
`VERCEL_OIDC_TOKEN`; `@vercel/oidc` refreshes it through the logged-in Vercel CLI
when necessary.

```bash
bunx vercel link --project gakurin --scope jtba-digital
bunx vercel env pull .env.development.local --environment=development
```

### Watch history

Signed-in users' watch history and subtitle-correction requests are stored by
Clerk user ID in the same durable libSQL database. Drizzle owns these persistent
application tables; the search FTS seed remains raw SQL for bulk loading.
Generate and commit a migration after changing
`app/infrastructure/database/schema.ts`:

```bash
bun run db:generate
```

Vercel Production builds apply committed migrations before building the
application. Preview and local builds skip this step. Run the same migration
manually when needed with:

```bash
bun run db:migrate:turso
```

Production migrations must remain backward-compatible with the currently live
deployment because a failed build does not roll back an already-applied schema
change.

Search refreshes must keep `user_watch_history`,
`transcript_change_requests`, and Drizzle's migration table intact.

After sign-in, the client imports the legacy
`early-buddhism:watch-history:v1` localStorage data once. The server merges by
`lastWatchedAt`, so older device data cannot overwrite newer account history.
The legacy key is removed only after a successful import.

Popular videos can be loaded from the GA4 Data API when these server-side variables are set:

```bash
GA4_PROPERTY_ID=517469983
GA4_POPULAR_VIDEO_LOOKBACK_DAYS=90
```

For authentication, use one of these options:

```bash
# OAuth user credentials for organizations that block service-account key creation.
GA4_OAUTH_CLIENT_ID=...
GA4_OAUTH_CLIENT_SECRET=...
GA4_OAUTH_REFRESH_TOKEN=...

# Or a service account key, when key creation is allowed.
GA4_SERVICE_ACCOUNT_JSON='{"client_email":"...","private_key":"..."}'
```

Instead of inline variables, `GOOGLE_APPLICATION_CREDENTIALS_JSON` or `GOOGLE_APPLICATION_CREDENTIALS` can point to Google `service_account` or `authorized_user` JSON credentials. You can also set `GA4_CLIENT_EMAIL` with `GA4_PRIVATE_KEY` for service-account credentials.

Update the generated popular-video ranking with:

```bash
bun run update-popular-videos
```

## Traffic report

Run the report with the GA4 read credentials above. The default window is 28
days ending three days ago in Japan. Both dates are inclusive.

```bash
bun run traffic:report
bun run traffic:report 2026-11-26 2026-12-23
GAKURIN_DATABASE_TARGET=turso bun run traffic:report
```

The last command also reads the daily crawler counters using the existing
Turso connection. Use a read-only token for reporting. Either source can be
used alone. Missing data appears as `不明` and inapplicable cells as `—`.

| Category            | Evidence                                                                           |
| ------------------- | ---------------------------------------------------------------------------------- |
| 一般の訪問（推定）  | Remaining GA4 events on the production hostname, including any undetected bots     |
| AI経由の訪問        | GA4 AI Assistant channel or a recognized AI session source, including tagged links |
| AIクローラー        | Page requests claiming a known AI agent name, including user-triggered fetches     |
| その他のBot（推定） | Other bot user agents on the server, and two suspected automation patterns in GA4  |

GA4 columns count `first_visit`, `session_start` and `video_start` events. The
two GA4 patterns require Direct traffic from Chrome on Windows with either
China / Chinese / 1600×1600 or Singapore / English / 1280×1200. These
site-specific estimates are applied at report time so historical periods can
be compared using the same rules. No GA4 filters or events are changed.

The production proxy counts matching page GETs before authentication and
routing, including redirects and missing pages. It skips API requests, static
assets and identifiable prefetches. The production build applies the Drizzle
migration. Only the Japanese calendar date, a fixed crawler label and a count
are stored. Counts are best effort and begin at deployment. Check the reported
dates for partial coverage.

`bot_requests` counts requests, including crawlers that never execute JavaScript.
Do not add it to GA4 counts. The sources can overlap. A user agent can be
spoofed and an AI fetch does not prove that the page was cited.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Contributors

- Masayuki Katsuyama（日本テーラワーダ仏教協会）

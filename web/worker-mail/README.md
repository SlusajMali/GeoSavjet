# Parcel mails

A visitor subscribes one saved parcel with an e-mail, without a login. Logic and tests: `web/src/mail/`. Routes:
`web/functions/mail/[[path]].ts`. Table schema: `web/functions/mail/schema.sql`. This folder is the scheduled Worker, because
Cloudflare Pages has no cron.

| setting | where | meaning |
|---|---|---|
| `MAIL_DB` | Pages and Worker | D1 database `geosavjet-mail` |
| `MAIL_SECRET` | secret, both, the same value | signs mail links and abuse counters. Never change it while subscriptions exist: links in later mails would stop working |
| `MAIL_MODE` | both | `brevo`; anything else off localhost means "uskoro" and nothing is sent |
| `BREVO_API_KEY` | secret, both | Brevo key |
| `MAIL_FROM` | both | sender address verified in Brevo |
| `MAIL_BASE_URL` | both | `https://geosavjet.pages.dev` |
| `MAIL_DAILY_CAP` | Pages, optional | confirmation mails per UTC day, default 100 |

- Localhost always writes to the `outbox` table and never sends. `GET /mail/outbox` needs localhost and `MAIL_MODE=outbox`.
- One run sends at most 8 danger mails and 4 reports (free Worker: 50 requests, 50 queries). The rest waits 6 hours.
- The free Worker's 10 ms CPU limit is not measured yet; check the first runs in the dashboard.
- Danger limits: frost and heat from `src/analysis/frost.ts`; rain 50 mm a day and gusts 75 km/h are provisional.

**Cron:** `0 3,9,15,21 * * *` (UTC), so the first run of a local day is at 4 or 5 in the morning.

**Local run.** Keep `wrangler.toml` outside the repo (or never commit it): `main` = path to this `index.ts`,
`[vars] MAIL_MODE = "outbox"`, `MAIL_BASE_URL = "http://127.0.0.1:8799"`, `MAIL_SECRET`, and `[[d1_databases]]` with binding
`MAIL_DB`, name `geosavjet-mail` and an all-zero id. From `web/`, all three with the same `--persist-to DIR`:

```
npx wrangler d1 execute geosavjet-mail --local --config X/wrangler.toml --persist-to DIR --file functions/mail/schema.sql
npx wrangler pages dev dist --port 8799 --ip 127.0.0.1 --d1 MAIL_DB=00000000-0000-0000-0000-000000000000 --persist-to DIR --binding MAIL_MODE=outbox --binding MAIL_SECRET=SAME
npx wrangler dev --config X/wrangler.toml --port 8798 --test-scheduled --persist-to DIR
```

Subscribe and confirm, then open `http://127.0.0.1:8798/__scheduled` and `http://127.0.0.1:8799/mail/outbox`.

# Campus Love Web and API

## Local setup

Use Node.js 22 and PostgreSQL. From the repository root, start the optional local database with `docker compose up -d postgres`, or provide your own PostgreSQL connection string.

```powershell
cd apps/web
npm ci
Copy-Item .env.example .env
notepad .env
npm start
```

Open http://localhost:3000. The example DATABASE_URL matches the local Compose database. Set CODE_SECRET to a random value and configure email before testing login. The application creates its tables on startup.

Generate a secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

## Configuration

| Variable | Purpose |
| --- | --- |
| DATABASE_URL | PostgreSQL connection string. Use the internal Render URL when hosting on Render. |
| CODE_SECRET | Long random secret for OTP verification. Required in hosting environments. |
| PUBLIC_ORIGIN | Exact public HTTPS origin. Render defaults to RENDER_EXTERNAL_URL. |
| COLLEGE_DOMAINS | Comma-separated approved email suffixes, ideally specific college domains. |
| RESEND_API_KEY | Resend sending API key for email over HTTPS. |
| MAIL_FROM | Verified sender address, for example `Campus Love <login@example.com>`. |
| SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS | Optional SMTP fallback when Resend is not configured. |
| PORT, HOST | Local listener settings. Render sets the port and binds to 0.0.0.0. |

Never commit `.env` or paste credentials into chat. Resend requires a verified sending domain for general recipients. Free Render web services block outbound SMTP ports, so use RESEND_API_KEY and MAIL_FROM on Render.

## Render deployment

After pushing the changes, create a Render Blueprint from this repository using `render.yaml`. Review the proposed web and database plans before applying. The blueprint connects DATABASE_URL to the database's internal connection string and generates CODE_SECRET. Enter COLLEGE_DOMAINS, RESEND_API_KEY and MAIL_FROM in Render. The free database is for testing and expires; select an appropriate plan for production.

For manual setup, create a PostgreSQL database and a Node Web Service with root directory `apps/web`, build command `npm ci && npm run build`, and start command `npm start`. Set DATABASE_URL to the database's internal URL and configure the other variables above. The health endpoint is `/healthz`.

If a previous Turso deployment contains real data, back it up and migrate it separately before switching traffic. This version creates a fresh PostgreSQL schema and does not import Turso data.

## Tests

```powershell
npm test
npm run build
node --env-file-if-exists=.env review-reports.js
```

Tests use an isolated PostgreSQL engine and injected email delivery. To test against a real PostgreSQL server, set TEST_DATABASE_URL to a dedicated empty test database before running `npm test`. The test creates and deletes test accounts, so never use a production database.

Before public launch, arrange privacy and retention policies, age assurance, staffed moderation, upload scanning, backups and monitoring.

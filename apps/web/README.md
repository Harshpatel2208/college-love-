# Campus Love Web and API

## Local development

Use Node.js 22.14 or newer.

```powershell
npm install
Copy-Item .env.example .env
notepad .env
npm start
```

Open http://localhost:3000. Without TURSO_DATABASE_URL, local development uses `data/campus.sqlite`. The database and .env are excluded from Git. Email login requires a working SMTP provider.

## Environment variables

| Variable | Purpose |
| --- | --- |
| TURSO_DATABASE_URL | Hosted libSQL/Turso database URL, such as `libsql://...` |
| TURSO_AUTH_TOKEN | Database access token for the hosted database |
| CODE_SECRET | Long random secret used to protect verification codes |
| PUBLIC_ORIGIN | Exact website origin, for example `https://your-project.vercel.app` |
| SMTP_HOST, SMTP_PORT, SMTP_SECURE | SMTP server settings |
| SMTP_USER, SMTP_PASS, MAIL_FROM | SMTP credentials and provider-approved sender |
| COLLEGE_DOMAINS | Comma-separated allowed email suffixes, ideally specific college domains |
| PORT, HOST, DATA_DIR | Local server settings |

Generate a secret locally with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Never commit credentials. Use two distinct approved email accounts to test mutual matching and chat.

## Deploy on Vercel

1. Import the GitHub repository and set Root Directory to `apps/web`. Select the **Other** framework preset.
2. Create a persistent Turso/libSQL database and configure TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel. Vercel Functions cannot persist a local SQLite file. The function refuses to start without a hosted database and CODE_SECRET.
3. Set CODE_SECRET, SMTP settings, COLLEGE_DOMAINS and PUBLIC_ORIGIN in the deployment environment. Set PUBLIC_ORIGIN to the exact HTTPS URL users will open. For a preview, use its deployment URL or leave PUBLIC_ORIGIN unset to use VERCEL_URL.
4. Deploy. The web assets are served from `public/` and `api/[...path].js` handles API requests.

Database tables are created on first API use. The mobile app must point to the deployed HTTPS origin. A native app build is distributed through Expo or app stores.

## Tests and operations

```powershell
npm test
npm run build
node --env-file-if-exists=.env review-reports.js
```

Tests use an isolated local database and injected email delivery. The report command is read-only and intended for authorized operators. Before public launch, arrange privacy and retention policies, age assurance, staffed moderation, upload scanning, backups and monitoring.

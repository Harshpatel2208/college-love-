# Campus Love

College connection app with a responsive website, shared API and React Native mobile client.

## Project structure

```text
apps/
  web/       Website, Node API, database adapter and Vercel configuration
    api/     Vercel Function entry point
    public/  Browser assets
    test/    API integration tests
  mobile/    Expo React Native app
archive/     Original prototype, kept for reference only
```

## Local development

```powershell
cd apps/web
npm install
Copy-Item .env.example .env
# Configure SMTP in .env before testing email login.
npm start
```

Open http://localhost:3000. The local server uses a file database unless a hosted Turso database is configured. See [web setup](apps/web/README.md) for environment variables and Vercel deployment.

For mobile, run `npm install` and `npm start` in `apps/mobile`. Set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env` to the reachable API origin. See [mobile setup](apps/mobile/README.md).

## Vercel

Import this GitHub repository into Vercel with **Root Directory** set to `apps/web` and framework preset **Other**. Configure the database, SMTP, public origin and code secret in Vercel Environment Variables before using the deployment. The mobile app is distributed separately and points at the deployed API URL.

No sample users are seeded. Two verified college accounts with completed profiles can test matching and chat.

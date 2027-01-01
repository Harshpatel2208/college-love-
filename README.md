# Campus Love

Campus Love contains a responsive website, a Node.js API, and an Expo React Native app. The web and mobile clients share a PostgreSQL database through the API.

## Structure

```text
apps/
  web/       Website, API, PostgreSQL adapter and tests
  mobile/    Expo React Native app
render.yaml  Render deployment blueprint
compose.yaml Local PostgreSQL for development
archive/     Historical prototype
```

## Local development

Start PostgreSQL with Docker Compose or use your own PostgreSQL instance.

```powershell
docker compose up -d postgres
cd apps/web
npm ci
Copy-Item .env.example .env
# Set DATABASE_URL, CODE_SECRET and email settings in .env.
npm start
```

Open http://localhost:3000. See [web setup](apps/web/README.md) for configuration and tests. For mobile setup see [mobile guide](apps/mobile/README.md).

## Render

After pushing these local changes, import the repository as a Render Blueprint using `render.yaml`. It defines a free web service and a free PostgreSQL database for testing. Review the plan before creating resources. Free Render PostgreSQL has an expiration period, so choose an appropriate paid plan for persistent production use. Configure Resend and college domains in Render before testing email login.

The mobile app points `EXPO_PUBLIC_API_URL` to the deployed Render HTTPS URL. It is built and distributed separately using Expo.

This local migration does not transfer any existing Turso data. Back up and migrate existing data before switching a live application.

# Campus Love Mobile

Expo React Native client for the shared Campus Love API.

```powershell
npm install
Copy-Item .env.example .env
notepad .env
npm start
```

Set `EXPO_PUBLIC_API_URL` to the API origin. Android emulators default to `http://10.0.2.2:3000`; iOS simulators default to `http://localhost:3000`. Physical devices need a reachable LAN address during development or the deployed HTTPS origin. Login sessions are stored in SecureStore.

For production, set the URL to the Vercel website origin and build the mobile app with Expo. Vercel hosts the website and API.

# Campus Love Mobile

Expo React Native client for the shared Campus Love API.

## Android test updates

In Me, select **Check for updates**. A newer release opens its APK download in the browser. Open the downloaded file and confirm installation in Android.

For each test release, increment `expo.android.versionCode` and bump `expo.version` in `app.json`. Regenerate the Android project so the native version matches, then build with the same package ID and signing key as the installed APK. Publish a normal GitHub Release tagged `android-v<versionCode>` with the APK attached as `Campus-Love-android.apk`. The app offers the highest compatible version code from the recent public releases. Keep the signing key available for future updates and outside Git.

```powershell
npm install
Copy-Item .env.example .env
notepad .env
npm start
```

Set `EXPO_PUBLIC_API_URL` to the API origin. Android emulators default to `http://10.0.2.2:3000`; iOS simulators default to `http://localhost:3000`. Physical devices need a reachable LAN address during development or the deployed HTTPS origin. Login sessions are stored in SecureStore.

For production, set the URL to the Vercel website origin and build the mobile app with Expo. Vercel hosts the website and API.

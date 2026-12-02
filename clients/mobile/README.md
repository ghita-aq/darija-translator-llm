# React Native mobile client

This Expo-managed React Native app submits text as JSON to the shared secured API. The user enters the API Basic-auth username and password on screen; they remain in component memory and are not hardcoded or persisted. The app never contains the Gemini provider key.

## Configure and run

Install Node.js 22.13 or later and the Expo Go app, then from the repository root run:

```powershell
npm --prefix clients/mobile install
npm --prefix clients/mobile start
```

The default endpoint targets the Android emulator host at `http://10.0.2.2:8080/darija-translator-api/api/translate`. For the iOS simulator use `http://localhost:8080/darija-translator-api/api/translate`; for a physical device or remote backend use an HTTPS endpoint reachable from that device. The endpoint can be set at bundle time with `EXPO_PUBLIC_API_URL` or edited in the app. HTTP is accepted only for local emulator/loopback development.

Run the mobile screen tests with `npm --prefix clients/mobile test`. They cover a successful translation request, blank input, authentication/provider errors, and remote HTTP rejection.
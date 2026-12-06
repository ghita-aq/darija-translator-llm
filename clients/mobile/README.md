# React Native mobile client

This Expo-managed React Native app submits text or speech recorded from the device microphone to the shared secured API. Audio requests show the detected transcript and the Darija translation. The app asks the operating system for microphone permission when recording begins. The user enters the API Basic-auth username and password on screen; they remain in component memory and are not hardcoded or persisted. The app never contains the Gemini provider key.

## Configure and run

Install Node.js 22.13 or later and the Expo Go app, then from the repository root run:

```powershell
npm --prefix clients/mobile install
npm --prefix clients/mobile start
```

The default endpoint targets the Android emulator host at `http://10.0.2.2:8080/darija-translator-api/api/translate`. For the iOS simulator use `http://localhost:8080/darija-translator-api/api/translate`; for a physical device or remote backend use an HTTPS endpoint reachable from that device. The endpoint can be set at bundle time with `EXPO_PUBLIC_API_URL` or edited in the app. HTTP is accepted only for local emulator/loopback development.

Tap **Record voice** and grant microphone access when prompted. Tap **Stop recording and translate** to stop the recording and send it to the API; no audio file selection is involved. Recordings must be 10 MiB or smaller. The app uses `expo-audio` for recording and `expo-file-system` to read the temporary recording as Base64, with dependency versions compatible with the project's Expo SDK; `npm --prefix clients/mobile ci` installs them from the lock file. Rebuild the native app after changing its microphone permission configuration.

Run the mobile screen tests with `npm --prefix clients/mobile test`. They cover text/audio requests, microphone permission and recording, transcript/translation display, blank input, authentication/provider errors, and remote HTTP rejection.
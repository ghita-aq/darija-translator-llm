# React Native mobile client

This Expo-managed React Native app submits text or speech recorded from the device microphone to the shared secured API. After recording, the transcript appears in the editable text box so it can be reviewed before translation. The app asks the operating system for microphone permission when recording begins. The user enters the API Basic-auth username and password on screen; they remain in component memory and are not hardcoded or persisted. The app never contains the Gemini provider key.

The screen behavior is in `App.js`; the React Native `StyleSheet` rules are kept separately in `styles/AppStyles.js` (React Native does not use browser CSS files).

## Configure and run

Install Node.js 22.13 or later and the Expo Go app, then from the repository root run:

```powershell
npm --prefix clients/mobile install
npm --prefix clients/mobile start
```

The default endpoint targets the Android emulator host at `http://10.0.2.2:8080/darija-translator-api/api/translate`. For the iOS simulator use `http://localhost:8080/darija-translator-api/api/translate`. During development, a physical device can use the backend's private LAN IPv4 address over HTTP, but that traffic (including Basic-auth credentials) is unencrypted and should only be used on a trusted network. Production builds and public API hosts require HTTPS. The endpoint can be set at bundle time with `EXPO_PUBLIC_API_URL` or edited in the app.

Tap **Record voice** and grant microphone access when prompted. Tap **Stop recording** to send the recording to the transcription endpoint and fill the text box; review or edit the transcript, then tap **Translate to Darija**. No audio file selection is involved. After translation, tap the speaker button to hear the Arabic-script Darija using the device's `ar-MA` speech voice (falling back to another installed Arabic voice); tap it again to stop. Recordings must be 10 MiB or smaller. The app uses `expo-audio` for recording, `expo-file-system` to read the temporary recording as Base64, and `expo-speech` for read-aloud, with dependency versions compatible with the project's Expo SDK; `npm --prefix clients/mobile ci` installs them from the lock file. Rebuild the native app after changing its microphone permission configuration.

Run the mobile screen tests with `npm --prefix clients/mobile test`. They cover text/audio requests, microphone permission and recording, transcript/translation display, blank input, authentication/provider errors, and remote HTTP rejection.
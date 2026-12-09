import React, { useEffect, useRef, useState } from "react";
import { fromByteArray } from "base64-js";
import * as FileSystem from "expo-file-system/legacy";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioRecorder } from "expo-audio";
import * as Speech from "expo-speech";
import { Ionicons } from "@expo/vector-icons";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  Text,
  TextInput,
  View
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import styles from "./styles/AppStyles";

const DEFAULT_API_URL = process.env.EXPO_PUBLIC_API_URL
  || "http://10.0.2.2:8080/darija-translator-api/api/translate";
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export default function App() {
  // Keep the screen state here; reusable visual rules live in styles/AppStyles.js.
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const speechPlayer = useAudioPlayer(null);
  const speechRequestId = useRef(0);
  const speechFileUri = useRef(null);
  const [apiUrl, setApiUrl] = useState(DEFAULT_API_URL);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [text, setText] = useState("");
  const [translation, setTranslation] = useState("");
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    const subscription = speechPlayer.addListener("playbackStatusUpdate", (status) => {
      if (status.didJustFinish) {
        setSpeaking(false);
        setStatusMessage("Translation complete.");
      }
      if (status.error) {
        setSpeaking(false);
        setStatusMessage("Could not play generated Darija audio. Try again or use the device voice.");
      }
    });
    return () => {
      subscription.remove();
      Speech.stop();
      if (speechFileUri.current) {
        FileSystem.deleteAsync(speechFileUri.current, { idempotent: true }).catch(() => {});
      }
    };
  }, [speechPlayer]);

  // Text translation is intentionally separate from transcription so the user can edit the transcript first.
  async function translate() {
    if (!text.trim()) {
      setError("Enter some text to translate.");
      setTranslation("");
      return;
    }
    if (!username || !password) {
      setError("Enter your API Basic-auth username and password.");
      setTranslation("");
      return;
    }

    setLoading(true);
    setError("");
    setStatusMessage("Translating…");
    setTranslation("");
    try {
      const endpoint = validateApiUrl(apiUrl);
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Authorization": `Basic ${encodeBasicCredentials(username, password)}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ text })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.message || body.error?.message || `Translation request failed (HTTP ${response.status}).`);
      }
      if (typeof body.translation !== "string" || !body.translation.trim()) {
        throw new Error("The API returned an empty translation.");
      }
      setTranslation(body.translation.trim());
      setStatusMessage("Translation complete.");
    } catch (requestError) {
      setError(requestError.message || "Could not reach the translation API.");
      setStatusMessage("");
    } finally {
      setLoading(false);
    }
  }

  async function startRecording() {
    setError("");
    setStatusMessage("");
    try {
      if (!username || !password) {
        throw new Error("Enter your API Basic-auth username and password.");
      }
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        throw new Error("Microphone permission was denied. Allow microphone access and try again.");
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setRecording(true);
      setTranslation("");
      setStatusMessage("Recording… tap stop when you’re finished.");
    } catch (recordingError) {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      setError(recordingError.message || "Could not start microphone recording.");
    }
  }

  // Read and delete the temporary recording, then pass its Base64 contents to the transcription endpoint.
  async function stopRecordingAndTranscribe() {
    let recordingUri = null;
    try {
      await audioRecorder.stop();
      setRecording(false);
      setStatusMessage("Transcribing your recording…");
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      recordingUri = audioRecorder.uri;
      if (!recordingUri) {
        throw new Error("No microphone recording was created.");
      }
      const audioBase64 = await FileSystem.readAsStringAsync(recordingUri, {
        encoding: FileSystem.EncodingType.Base64
      });
      await FileSystem.deleteAsync(recordingUri, { idempotent: true });
      recordingUri = null;
      if (!audioBase64 || audioBase64.length > Math.ceil(MAX_AUDIO_BYTES / 3) * 4) {
        throw new Error("Record non-empty audio that is 10 MiB or smaller.");
      }

      await transcribeAudio(audioBase64);
    } catch (recordingError) {
      setError(recordingError.message || "Could not read the microphone recording.");
      setStatusMessage("");
    } finally {
      if (recordingUri) {
        await FileSystem.deleteAsync(recordingUri, { idempotent: true }).catch(() => {});
      }
      setRecording(false);
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    }
  }

  async function transcribeAudio(audioBase64) {
    setLoading(true);
    setError("");
    setStatusMessage("Transcribing your recording…");
    setTranslation("");
    try {
      const endpoint = new URL(validateApiUrl(apiUrl));
      const basePath = endpoint.pathname.replace(/\/+$/, "");
      endpoint.pathname = `${basePath}/audio/transcription`;
      const requestOptions = {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Authorization": `Basic ${encodeBasicCredentials(username, password)}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ audioBase64, mimeType: "audio/mp4" })
      };
      let response = await fetch(endpoint.toString(), requestOptions);
      if (response.status === 404) {
        // Older backend deployments expose combined audio translation but not transcription-only yet.
        endpoint.pathname = `${basePath}/audio`;
        response = await fetch(endpoint.toString(), requestOptions);
      }
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.message || body.error?.message || `Transcription request failed (HTTP ${response.status}).`);
      }
      if (typeof body.transcription !== "string" || !body.transcription.trim()) {
        throw new Error("The API returned an empty transcription.");
      }
      setText(body.transcription.trim());
      setStatusMessage("Transcript ready. Review it, then translate.");
    } catch (requestError) {
      setError(requestError.message || "Could not reach the translation API.");
      setStatusMessage("");
    } finally {
      setLoading(false);
    }
  }

  async function toggleSpeech() {
    if (!translation) return;
    if (speaking) {
      speechRequestId.current += 1;
      speechPlayer.pause();
      Speech.stop();
      setSpeaking(false);
      setStatusMessage("Speech stopped.");
      return;
    }

    const requestId = speechRequestId.current + 1;
    speechRequestId.current = requestId;
    speechPlayer.pause();
    Speech.stop();
    setSpeaking(true);
    setStatusMessage("Preparing Darija audio…");
    try {
      const endpoint = new URL(validateApiUrl(apiUrl));
      endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, "")}/speech`;
      const response = await fetch(endpoint.toString(), {
        method: "POST",
        headers: {
          "Accept": "audio/wav",
          "Authorization": `Basic ${encodeBasicCredentials(username, password)}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ text: translation })
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || body.error?.message || `Speech request failed (HTTP ${response.status}).`);
      }

      const audioBytes = new Uint8Array(await response.arrayBuffer());
      if (!audioBytes.length) {
        throw new Error("The speech API returned empty audio.");
      }
      if (!FileSystem.cacheDirectory) {
        throw new Error("Temporary audio storage is unavailable.");
      }
      const fileUri = `${FileSystem.cacheDirectory}darija-speech-${Date.now()}.wav`;
      await FileSystem.writeAsStringAsync(fileUri, fromByteArray(audioBytes), {
        encoding: FileSystem.EncodingType.Base64
      });
      if (requestId !== speechRequestId.current) {
        await FileSystem.deleteAsync(fileUri, { idempotent: true });
        return;
      }

      const previousFileUri = speechFileUri.current;
      speechPlayer.replace({ uri: fileUri });
      speechFileUri.current = fileUri;
      if (previousFileUri) {
        await FileSystem.deleteAsync(previousFileUri, { idempotent: true }).catch(() => {});
      }
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      speechPlayer.play();
      setStatusMessage("Reading the Darija translation aloud…");
    } catch {
      if (requestId !== speechRequestId.current) return;
      setStatusMessage("Using your device's voice because Darija audio is unavailable.");
      Speech.speak(translation, {
        language: "ar-MA",
        rate: 0.92,
        onDone: () => {
          if (requestId !== speechRequestId.current) return;
          setSpeaking(false);
          setStatusMessage("Translation complete.");
        },
        onStopped: () => {
          if (requestId === speechRequestId.current) setSpeaking(false);
        },
        onError: () => {
          if (requestId !== speechRequestId.current) return;
          setSpeaking(false);
          setStatusMessage("Could not read the translation aloud.");
        }
      });
    }
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="dark-content" />
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={styles.hero}>
              <Text style={styles.eyebrow}>Moroccan Arabic</Text>
              <Text style={styles.title}>Darija Translator</Text>
              <Text style={styles.subtitle}>Write or dictate a message, review it, and hear Darija aloud.</Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Text to translate</Text>
              <View style={styles.textAreaContainer}>
                <TextInput
                  accessibilityLabel="Text to translate"
                  accessibilityHint="Type a message or record speech, then review the text before translating."
                  multiline
                  onChangeText={(value) => {
                    setText(value);
                    setTranslation("");
                    setError("");
                    setStatusMessage("");
                    if (speaking) {
                      speechRequestId.current += 1;
                      speechPlayer.pause();
                      Speech.stop();
                      setSpeaking(false);
                    }
                  }}
                  placeholder="Type or dictate a message…"
                  style={[styles.input, styles.textArea]}
                  textAlignVertical="top"
                  value={text}
                />
                <Pressable
                  accessibilityLabel={recording ? "Stop recording" : "Record voice"}
                  accessibilityRole="button"
                  disabled={loading}
                  onPress={recording ? stopRecordingAndTranscribe : startRecording}
                  style={({ pressed }) => [
                    styles.micButton,
                    recording && styles.micButtonRecording,
                    pressed && styles.buttonPressed,
                    loading && styles.buttonDisabled
                  ]}
                >
                  <Ionicons
                    name={recording ? "stop" : "mic"}
                    size={21}
                    color="#ffffff"
                  />
                </Pressable>
              </View>
              <Text style={styles.helperText}>Your transcript appears here for review before translation.</Text>
              <Pressable
                accessibilityRole="button"
                disabled={loading || recording}
                onPress={translate}
                style={({ pressed }) => [styles.button, pressed && styles.buttonPressed, (loading || recording) && styles.buttonDisabled]}
              >
                {loading ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={styles.buttonText}>Translate to Darija</Text>
                )}
              </Pressable>
              {statusMessage ? (
                <Text accessibilityLiveRegion="polite" style={[styles.status, recording && styles.statusRecording]}>
                  {statusMessage}
                </Text>
              ) : null}
              {error ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {error}
                </Text>
              ) : null}
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>API connection</Text>
              <Text style={styles.label}>Translation endpoint</Text>
              <TextInput
                accessibilityLabel="API endpoint"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                onChangeText={setApiUrl}
                placeholder="https://api.example.com/api/translate"
                style={styles.input}
                value={apiUrl}
              />
              {__DEV__ && isPrivateLanHttpApiUrl(apiUrl) ? (
                <Text accessibilityLiveRegion="polite" style={styles.securityWarning}>
                  This private-LAN HTTP connection is not encrypted. Use only on a trusted network; use HTTPS in production.
                </Text>
              ) : null}
              <Text style={styles.label}>API username</Text>
              <TextInput
                accessibilityLabel="API username"
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={setUsername}
                placeholder="Username"
                style={styles.input}
                value={username}
              />
              <Text style={styles.label}>API password</Text>
              <TextInput
                accessibilityLabel="API password"
                autoCapitalize="none"
                onChangeText={setPassword}
                placeholder="Password"
                secureTextEntry
                style={styles.input}
                value={password}
              />
            </View>

            {translation ? (
              <View style={styles.result}>
                <View style={styles.resultHeader}>
                  <Text style={styles.sectionTitle}>Translation</Text>
                  <Pressable
                    accessibilityLabel={speaking ? "Stop reading translation" : "Read translation aloud"}
                    accessibilityRole="button"
                    onPress={toggleSpeech}
                    style={({ pressed }) => [styles.speakerButton, pressed && styles.speakerButtonPressed, speaking && styles.speakerButtonActive]}
                  >
                    <Ionicons name={speaking ? "volume-high" : "volume-medium"} size={22} color="#2456a6" />
                  </Pressable>
                </View>
                <Text accessibilityLabel="Darija translation" style={styles.translation}>
                  {translation}
                </Text>
              </View>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

// Remote servers must use HTTPS; local development may target emulator/loopback or a private LAN address.
function validateApiUrl(value) {
  let endpoint;
  try {
    endpoint = new URL(value.trim());
  } catch {
    throw new Error("Enter a valid absolute API URL.");
  }

  if (!["http:", "https:"].includes(endpoint.protocol) || endpoint.username || endpoint.password) {
    throw new Error("Use an HTTP(S) endpoint without credentials in its URL.");
  }
  const host = endpoint.hostname.toLowerCase();
  const isLocal = ["localhost", "127.0.0.1", "::1", "[::1]", "10.0.2.2"].includes(host);
  if (endpoint.protocol !== "https:" && !isLocal && !(__DEV__ && isPrivateIpv4Address(host))) {
    throw new Error("Use HTTPS for API servers outside this device.");
  }
  return endpoint.toString();
}

function isPrivateLanHttpApiUrl(value) {
  try {
    const endpoint = new URL(value.trim());
    return endpoint.protocol === "http:" && isPrivateIpv4Address(endpoint.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function isPrivateIpv4Address(host) {
  const octets = host.split(".");
  if (octets.length !== 4 || octets.some((octet) => !/^\d{1,3}$/.test(octet) || Number(octet) > 255)) {
    return false;
  }

  const [first, second] = octets.map(Number);
  return first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168);
}

function encodeBasicCredentials(user, pass) {
  const encoded = encodeURIComponent(`${user}:${pass}`);
  const bytes = [];
  for (let index = 0; index < encoded.length; index += 1) {
    if (encoded[index] === "%") {
      bytes.push(Number.parseInt(encoded.slice(index + 1, index + 3), 16));
      index += 2;
    } else {
      bytes.push(encoded.charCodeAt(index));
    }
  }
  return fromByteArray(Uint8Array.from(bytes));
}

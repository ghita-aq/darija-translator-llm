import React, { useState } from "react";
import { fromByteArray } from "base64-js";
import * as FileSystem from "expo-file-system/legacy";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

const DEFAULT_API_URL = process.env.EXPO_PUBLIC_API_URL
  || "http://10.0.2.2:8080/darija-translator-api/api/translate";
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export default function App() {
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [apiUrl, setApiUrl] = useState(DEFAULT_API_URL);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [text, setText] = useState("");
  const [transcription, setTranscription] = useState("");
  const [translation, setTranslation] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);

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
    setTranscription("");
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
    } catch (requestError) {
      setError(requestError.message || "Could not reach the translation API.");
    } finally {
      setLoading(false);
    }
  }

  async function startRecording() {
    setError("");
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
      setTranscription("");
      setTranslation("");
    } catch (recordingError) {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      setError(recordingError.message || "Could not start microphone recording.");
    }
  }

  async function stopRecordingAndTranslate() {
    let recordingUri = null;
    try {
      await audioRecorder.stop();
      setRecording(false);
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

      await translateAudio(audioBase64);
    } catch (recordingError) {
      setError(recordingError.message || "Could not read the microphone recording.");
    } finally {
      if (recordingUri) {
        await FileSystem.deleteAsync(recordingUri, { idempotent: true }).catch(() => {});
      }
      setRecording(false);
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    }
  }

  async function translateAudio(audioBase64) {
    setLoading(true);
    setError("");
    setTranscription("");
    setTranslation("");
    try {
      const endpoint = new URL(validateApiUrl(apiUrl));
      endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, "")}/audio`;
      const response = await fetch(endpoint.toString(), {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Authorization": `Basic ${encodeBasicCredentials(username, password)}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ audioBase64, mimeType: "audio/mp4" })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.message || body.error?.message || `Audio request failed (HTTP ${response.status}).`);
      }
      if (typeof body.transcription !== "string" || !body.transcription.trim()) {
        throw new Error("The API returned an empty transcription.");
      }
      if (typeof body.translation !== "string" || !body.translation.trim()) {
        throw new Error("The API returned an empty translation.");
      }
      setTranscription(body.transcription.trim());
      setTranslation(body.translation.trim());
    } catch (requestError) {
      setError(requestError.message || "Could not reach the translation API.");
    } finally {
      setLoading(false);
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
              <Text style={styles.subtitle}>Translate a phrase with your secured API.</Text>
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

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Text to translate</Text>
              <TextInput
                accessibilityLabel="Text to translate"
                multiline
                onChangeText={setText}
                placeholder="Type a word, sentence, or message…"
                style={[styles.input, styles.textArea]}
                textAlignVertical="top"
                value={text}
              />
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
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Audio to translate</Text>
              <Pressable
                accessibilityRole="button"
                disabled={loading}
                onPress={recording ? stopRecordingAndTranslate : startRecording}
                style={({ pressed }) => [styles.button, recording && styles.recordingButton, pressed && styles.buttonPressed, loading && styles.buttonDisabled]}
              >
                <Text style={styles.buttonText}>{recording ? "Stop recording and translate" : "Record voice"}</Text>
              </Pressable>
              <Text style={styles.audioHint}>
                {recording ? "Recording from your microphone…" : "Tap to start recording; tap again to stop and send."}
              </Text>
              {loading ? <ActivityIndicator color="#2456a6" /> : null}
            </View>

            {error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            ) : null}

            {translation ? (
              <View style={styles.result}>
                {transcription ? (
                  <>
                    <Text style={styles.sectionTitle}>Detected text</Text>
                    <Text accessibilityLabel="Detected text" style={styles.translation}>
                      {transcription}
                    </Text>
                  </>
                ) : null}
                <Text style={styles.sectionTitle}>Translation</Text>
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
  if (endpoint.protocol !== "https:" && !isLocal) {
    throw new Error("Use HTTPS for API servers outside this device.");
  }
  return endpoint.toString();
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

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f3f6fb"
  },
  flex: {
    flex: 1
  },
  content: {
    gap: 18,
    padding: 20,
    paddingBottom: 36
  },
  hero: {
    borderRadius: 18,
    backgroundColor: "#173b6c",
    padding: 22
  },
  eyebrow: {
    color: "#d8e5fb",
    fontSize: 12,
    letterSpacing: 1.4,
    textTransform: "uppercase"
  },
  title: {
    marginTop: 6,
    color: "#ffffff",
    fontSize: 26,
    fontWeight: "700"
  },
  subtitle: {
    marginTop: 8,
    color: "#e5edfc",
    fontSize: 14
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#dfe5ef",
    backgroundColor: "#ffffff",
    padding: 16
  },
  sectionTitle: {
    marginBottom: 12,
    color: "#173b6c",
    fontSize: 17,
    fontWeight: "700"
  },
  label: {
    marginBottom: 6,
    color: "#394760",
    fontSize: 13,
    fontWeight: "600"
  },
  input: {
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#cbd3e1",
    borderRadius: 9,
    backgroundColor: "#ffffff",
    color: "#172033",
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15
  },
  textArea: {
    minHeight: 130,
    marginBottom: 14,
    lineHeight: 22
  },
  button: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 9,
    backgroundColor: "#2456a6",
    paddingHorizontal: 14
  },
  buttonPressed: {
    backgroundColor: "#183f80"
  },
  buttonDisabled: {
    opacity: 0.7
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "700"
  },
  secondaryButton: {
    backgroundColor: "#47617f"
  },
  recordingButton: {
    backgroundColor: "#a4262c"
  },
  audioHint: {
    marginTop: 10,
    color: "#526079",
    fontSize: 13
  },
  selectedAudio: {
    color: "#526173",
    marginTop: 10
  },
  error: {
    borderRadius: 9,
    backgroundColor: "#fff0f0",
    color: "#8b1e25",
    padding: 12
  },
  result: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d7e8dd",
    backgroundColor: "#edf8f2",
    padding: 16
  },
  translation: {
    color: "#142a24",
    fontSize: 20,
    lineHeight: 32,
    textAlign: "right",
    writingDirection: "rtl"
  }
});
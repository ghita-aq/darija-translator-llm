import React, { useState } from "react";
import { fromByteArray } from "base64-js";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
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
const SUPPORTED_AUDIO_TYPES = new Set([
  "audio/aac", "audio/aiff", "audio/alaw", "audio/flac", "audio/l16", "audio/m4a",
  "audio/mp3", "audio/mp4", "audio/mpeg", "audio/mulaw", "audio/ogg", "audio/opus",
  "audio/wav", "audio/webm"
]);
const AUDIO_MIME_TYPES_BY_EXTENSION = {
  aac: "audio/aac",
  aif: "audio/aiff",
  aiff: "audio/aiff",
  alaw: "audio/alaw",
  flac: "audio/flac",
  l16: "audio/l16",
  m4a: "audio/m4a",
  mp3: "audio/mp3",
  mp4: "audio/mp4",
  mulaw: "audio/mulaw",
  ogg: "audio/ogg",
  opus: "audio/opus",
  wav: "audio/wav",
  webm: "audio/webm"
};

export default function App() {
  const [apiUrl, setApiUrl] = useState(DEFAULT_API_URL);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [text, setText] = useState("");
  const [audioFile, setAudioFile] = useState(null);
  const [transcription, setTranscription] = useState("");
  const [translation, setTranslation] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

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

  async function pickAudio() {
    setError("");
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["audio/*"],
        copyToCacheDirectory: true
      });
      if (result.canceled) {
        return;
      }

      const asset = result.assets?.[0];
      if (!asset?.uri || !asset.name) {
        throw new Error("Could not read the selected audio file.");
      }
      if (typeof asset.size === "number" && (asset.size === 0 || asset.size > MAX_AUDIO_BYTES)) {
        throw new Error("Choose a non-empty audio file that is 10 MiB or smaller.");
      }

      const mimeType = getAudioMimeType(asset);
      if (!SUPPORTED_AUDIO_TYPES.has(mimeType)) {
        throw new Error("Choose a supported audio format (WAV, MP3, AAC, M4A, OGG, OPUS, FLAC, or WEBM).");
      }

      setAudioFile({ ...asset, mimeType });
      setTranscription("");
      setTranslation("");
    } catch (pickerError) {
      setError(pickerError.message || "Could not choose an audio file.");
    }
  }

  async function translateAudio() {
    if (!audioFile) {
      setError("Choose an audio file to translate.");
      setTranscription("");
      setTranslation("");
      return;
    }
    if (!username || !password) {
      setError("Enter your API Basic-auth username and password.");
      setTranscription("");
      setTranslation("");
      return;
    }

    setLoading(true);
    setError("");
    setTranscription("");
    setTranslation("");
    try {
      const endpoint = new URL(validateApiUrl(apiUrl));
      endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, "")}/audio`;
      const audioBase64 = await FileSystem.readAsStringAsync(audioFile.uri, {
        encoding: FileSystem.EncodingType.Base64
      });
      if (!audioBase64 || audioBase64.length > Math.ceil(MAX_AUDIO_BYTES / 3) * 4) {
        throw new Error("Choose a non-empty audio file that is 10 MiB or smaller.");
      }

      const response = await fetch(endpoint.toString(), {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Authorization": `Basic ${encodeBasicCredentials(username, password)}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ audioBase64, mimeType: audioFile.mimeType })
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
                disabled={loading}
                onPress={translate}
                style={({ pressed }) => [styles.button, pressed && styles.buttonPressed, loading && styles.buttonDisabled]}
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
                onPress={pickAudio}
                style={({ pressed }) => [styles.button, styles.secondaryButton, pressed && styles.buttonPressed, loading && styles.buttonDisabled]}
              >
                <Text style={styles.buttonText}>Choose audio file</Text>
              </Pressable>
              {audioFile ? <Text style={styles.selectedAudio}>Selected: {audioFile.name}</Text> : null}
              <Pressable
                accessibilityRole="button"
                disabled={loading}
                onPress={translateAudio}
                style={({ pressed }) => [styles.button, pressed && styles.buttonPressed, loading && styles.buttonDisabled]}
              >
                {loading ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={styles.buttonText}>Transcribe and translate</Text>
                )}
              </Pressable>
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

function getAudioMimeType(asset) {
  const declaredType = asset.mimeType?.split(";")[0].trim().toLowerCase();
  if (declaredType && SUPPORTED_AUDIO_TYPES.has(declaredType)) {
    return declaredType;
  }
  const extension = asset.name.split(".").pop().toLowerCase();
  return AUDIO_MIME_TYPES_BY_EXTENSION[extension] || declaredType || "";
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
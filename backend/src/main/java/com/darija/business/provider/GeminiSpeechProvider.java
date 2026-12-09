package com.darija.business.provider;

import com.darija.business.SpeechAudio;
import com.darija.business.SpeechProvider;
import com.darija.exceptions.TranslationProviderException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.enterprise.context.ApplicationScoped;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Base64;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

/**
 * Generates Darija speech with Gemini TTS so the browser can play natural Arabic audio
 * instead of relying on whatever voices happen to be installed on the user's device.
 */
@ApplicationScoped
public class GeminiSpeechProvider implements SpeechProvider {
    private static final String DEFAULT_MODEL = "gemini-3.8-flash-lite-tts";
    private static final String DEFAULT_VOICE = "Kore";
    private static final String DEFAULT_API_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";

    private final HttpClient httpClient;
    private final ObjectMapper objectMapper;
    private final String apiKey;
    private final String model;
    private final String voice;
    private final String apiUrl;

    public GeminiSpeechProvider() {
        this(
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build(),
                new ObjectMapper(),
                System.getenv("GEMINI_API_KEY"),
                environmentOrDefault("GEMINI_TTS_MODEL", DEFAULT_MODEL),
                environmentOrDefault("GEMINI_TTS_VOICE", DEFAULT_VOICE),
                DEFAULT_API_URL);
    }

    GeminiSpeechProvider(HttpClient httpClient, ObjectMapper objectMapper, String apiKey,
                         String model, String voice, String apiUrl) {
        this.httpClient = httpClient;
        this.objectMapper = objectMapper;
        this.apiKey = apiKey;
        this.model = model;
        this.voice = voice;
        this.apiUrl = apiUrl;
    }

    @Override
    public SpeechAudio synthesize(String text) {
        if (apiKey == null || apiKey.isBlank()) {
            throw new TranslationProviderException("GEMINI_API_KEY is not configured.");
        }
        if (text == null || text.isBlank()) {
            throw new TranslationProviderException("Text to synthesize must not be blank.");
        }

        Map<String, Object> payload = Map.of(
                "model", model,
                "input", List.of(Map.of(
                        "type", "user_input",
                        "content", List.of(Map.of("type", "text", "text", text)))),
                "response_format", Map.of("type", "audio", "mime_type", "audio/wav"),
                "generation_config", Map.of("speech_config", List.of(Map.of("voice", voice))));

        try {
            String body = objectMapper.writeValueAsString(payload);
            HttpRequest request = HttpRequest.newBuilder(URI.create(apiUrl))
                    .timeout(Duration.ofSeconds(60))
                    .header("Content-Type", "application/json")
                    .header("x-goog-api-key", apiKey)
                    .POST(HttpRequest.BodyPublishers.ofString(body))
                    .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new TranslationProviderException("Gemini speech returned HTTP " + response.statusCode() + ".");
            }

            SpeechAudio audio = findAudio(objectMapper.readTree(response.body()));
            if (audio == null || audio.audio().length == 0) {
                throw new TranslationProviderException("Gemini returned no speech audio.");
            }
            if (!isWaveFile(audio.audio())) {
                throw new TranslationProviderException("Gemini returned speech in an unsupported format.");
            }
            return new SpeechAudio(audio.audio(), "audio/wav");
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new TranslationProviderException("Gemini speech request was interrupted.", exception);
        } catch (IOException | IllegalArgumentException exception) {
            throw new TranslationProviderException("Gemini speech request failed.", exception);
        }
    }

    private SpeechAudio findAudio(JsonNode node) {
        if (node == null) {
            return null;
        }
        if (node.isObject()) {
            JsonNode inlineData = node.has("inline_data") ? node.get("inline_data") : node.get("inlineData");
            if (inlineData != null) {
                return decodeAudio(inlineData);
            }
            if ("audio".equalsIgnoreCase(node.path("type").asText("")) && node.path("data").isTextual()) {
                return decodeAudio(node);
            }
            for (Iterator<JsonNode> children = node.elements(); children.hasNext(); ) {
                SpeechAudio audio = findAudio(children.next());
                if (audio != null) {
                    return audio;
                }
            }
        } else if (node.isArray()) {
            for (JsonNode child : node) {
                SpeechAudio audio = findAudio(child);
                if (audio != null) {
                    return audio;
                }
            }
        }
        return null;
    }

    private SpeechAudio decodeAudio(JsonNode node) {
        String data = node.path("data").asText("");
        if (data.isBlank()) {
            return null;
        }
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(data);
        } catch (IllegalArgumentException exception) {
            return null;
        }
        String mimeType = node.path("mime_type").asText(node.path("mimeType").asText("audio/wav"));
        return new SpeechAudio(bytes, mimeType);
    }

    private boolean isWaveFile(byte[] audio) {
        return audio.length >= 12
                && audio[0] == 'R' && audio[1] == 'I' && audio[2] == 'F' && audio[3] == 'F'
                && audio[8] == 'W' && audio[9] == 'A' && audio[10] == 'V' && audio[11] == 'E';
    }

    private static String environmentOrDefault(String name, String fallback) {
        String value = System.getenv(name);
        return value == null || value.isBlank() ? fallback : value;
    }
}

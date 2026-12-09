package com.darija.business.provider;

import com.darija.business.TranslationProvider;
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
import java.util.List;
import java.util.Map;

/** Calls Gemini for text translation and enforces the app's Arabic-script Darija requirement. */
@ApplicationScoped
public class GeminiTranslationProvider implements TranslationProvider {
    private static final String DEFAULT_MODEL = "gemini-3.5-flash-lite";
    private static final String API_URL = "https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent";
    private static final String ARABIC_SCRIPT_INSTRUCTION =
            "Write the translation in Arabic script letters (حروف عربية), the way Moroccans write Darija in chats. "
                    + "Never use Latin letters, Arabizi, or Franco-Arabic transliteration; for example, write "
                    + "\"واش نتا مزيان؟\" instead of \"wach nta mzyan?\".";
    private static final String SCRIPT_RETRY_INSTRUCTION =
            "Your previous answer was not written in Arabic script. Answer again using Arabic letters only.";

    private final HttpClient httpClient;
    private final ObjectMapper objectMapper;
    private final String apiKey;
    private final String model;
    private final String apiUrlTemplate;

    public GeminiTranslationProvider() {
        this(
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build(),
                new ObjectMapper(),
                System.getenv("GEMINI_API_KEY"),
                System.getenv().getOrDefault("GEMINI_MODEL", DEFAULT_MODEL),
                API_URL);
    }

    GeminiTranslationProvider(HttpClient httpClient, ObjectMapper objectMapper) {
        this(
                httpClient,
                objectMapper,
                System.getenv("GEMINI_API_KEY"),
                System.getenv().getOrDefault("GEMINI_MODEL", DEFAULT_MODEL),
                API_URL);
    }

    GeminiTranslationProvider(HttpClient httpClient, ObjectMapper objectMapper, String apiKey,
                              String model, String apiUrlTemplate) {
        this.httpClient = httpClient;
        this.objectMapper = objectMapper;
        this.apiKey = apiKey;
        this.model = model;
        this.apiUrlTemplate = apiUrlTemplate;
    }

    @Override
    public String translateToDarija(String text) {
        if (apiKey == null || apiKey.isBlank()) {
            throw new TranslationProviderException("GEMINI_API_KEY is not configured.");
        }

        String prompt = buildPrompt(text);
        String translation = requestTranslation(prompt);
        if (!containsArabicScript(translation)) {
            translation = requestTranslation(prompt + "\n\n" + SCRIPT_RETRY_INSTRUCTION);
        }
        if (!containsArabicScript(translation)) {
            throw new TranslationProviderException("Gemini did not return Arabic-script Darija.");
        }
        return translation;
    }

    private String buildPrompt(String text) {
        return "Translate the following text into natural, everyday Moroccan Arabic (Darija). "
                + ARABIC_SCRIPT_INSTRUCTION
                + " Preserve the original meaning and tone."
                + " Return only the translation, with no explanation or transliteration.\n\n" + text;
    }

    private String requestTranslation(String prompt) {
        Map<String, Object> payload = Map.of("contents", List.of(Map.of("parts", List.of(Map.of("text", prompt)))));

        try {
            String body = objectMapper.writeValueAsString(payload);
            HttpRequest request = HttpRequest.newBuilder(URI.create(apiUrlTemplate.formatted(model)))
                    .timeout(Duration.ofSeconds(45))
                    .header("Content-Type", "application/json")
                    .header("x-goog-api-key", apiKey)
                    .POST(HttpRequest.BodyPublishers.ofString(body))
                    .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new TranslationProviderException("Gemini returned HTTP " + response.statusCode() + ".");
            }

            JsonNode translation = objectMapper.readTree(response.body())
                    .path("candidates").path(0).path("content").path("parts").path(0).path("text");
            if (!translation.isTextual() || translation.asText().isBlank()) {
                throw new TranslationProviderException("Gemini returned an empty translation.");
            }
            return translation.asText().trim();
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new TranslationProviderException("Gemini request was interrupted.", exception);
        } catch (IOException | IllegalArgumentException exception) {
            throw new TranslationProviderException("Gemini request failed.", exception);
        }
    }

    private boolean containsArabicScript(String value) {
        return value.codePoints().anyMatch(codePoint -> Character.UnicodeScript.of(codePoint) == Character.UnicodeScript.ARABIC);
    }
}
package com.darija.provider;

import com.darija.service.TranslationProvider;
import com.darija.service.TranslationProviderException;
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

@ApplicationScoped
public class GeminiTranslationProvider implements TranslationProvider {
    private static final String DEFAULT_MODEL = "gemini-3.5-flash-lite";
    private static final String API_URL = "https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent";

    private final HttpClient httpClient;
    private final ObjectMapper objectMapper;

    public GeminiTranslationProvider() {
        this(HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build(), new ObjectMapper());
    }

    GeminiTranslationProvider(HttpClient httpClient, ObjectMapper objectMapper) {
        this.httpClient = httpClient;
        this.objectMapper = objectMapper;
    }

    @Override
    public String translateToDarija(String text) {
        String apiKey = System.getenv("GEMINI_API_KEY");
        if (apiKey == null || apiKey.isBlank()) {
            throw new TranslationProviderException("GEMINI_API_KEY is not configured.");
        }

        String model = System.getenv().getOrDefault("GEMINI_MODEL", DEFAULT_MODEL);
        String prompt = "Translate the following text into natural Moroccan Arabic (Darija). "
                + "Return only the translation, preserving the original meaning and tone.\n\n" + text;
        Map<String, Object> payload = Map.of("contents", List.of(Map.of("parts", List.of(Map.of("text", prompt)))));

        try {
            String body = objectMapper.writeValueAsString(payload);
            HttpRequest request = HttpRequest.newBuilder(URI.create(API_URL.formatted(model)))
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
}
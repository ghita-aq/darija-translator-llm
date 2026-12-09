package com.darija.business.provider;

import com.darija.models.AudioTranslationResponse;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

class GeminiAudioTranslationProviderTest {
    @Test
    void submitsAudioToGeminiAndParsesBothTextFields() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        ObjectMapper objectMapper = new ObjectMapper();
        AtomicReference<String> requestBody = new AtomicReference<>();
        AtomicReference<String> apiKey = new AtomicReference<>();
        String generatedContent = objectMapper.writeValueAsString(Map.of(
                "transcription", "Good morning",
                "translation", "صباح الخير"));
        String responseBody = objectMapper.writeValueAsString(Map.of(
                "candidates", List.of(Map.of("content", Map.of("parts", List.of(Map.of("text", generatedContent)))))));
        server.createContext("/models/test-model:generateContent", exchange -> {
            requestBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            apiKey.set(exchange.getRequestHeaders().getFirst("x-goog-api-key"));
            byte[] response = responseBody.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            exchange.getResponseBody().write(response);
            exchange.close();
        });
        server.start();

        try {
            String endpoint = "http://127.0.0.1:%d/models/%%s:generateContent".formatted(server.getAddress().getPort());
            GeminiAudioTranslationProvider provider = new GeminiAudioTranslationProvider(
                    HttpClient.newHttpClient(), objectMapper, "test-key", "test-model", endpoint);
            byte[] audio = "audio-data".getBytes(StandardCharsets.UTF_8);

            AudioTranslationResponse result = provider.transcribeAndTranslate(audio, "audio/wav");

            assertEquals("Good morning", result.getTranscription());
            assertEquals("صباح الخير", result.getTranslation());
            assertEquals("test-key", apiKey.get());
            JsonNode payload = objectMapper.readTree(requestBody.get());
            JsonNode audioPart = payload.path("contents").path(0).path("parts").path(1).path("inline_data");
            assertEquals("audio/wav", audioPart.path("mime_type").asText());
            assertEquals(Base64.getEncoder().encodeToString(audio), audioPart.path("data").asText());
        } finally {
            server.stop(0);
        }
    }

    @Test
    void submitsAudioForTranscriptionOnly() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        ObjectMapper objectMapper = new ObjectMapper();
        AtomicReference<String> requestBody = new AtomicReference<>();
        String generatedContent = objectMapper.writeValueAsString(Map.of("transcription", "Good morning"));
        String responseBody = objectMapper.writeValueAsString(Map.of(
                "candidates", List.of(Map.of("content", Map.of("parts", List.of(Map.of("text", generatedContent)))))));
        server.createContext("/models/test-model:generateContent", exchange -> {
            requestBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] response = responseBody.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            exchange.getResponseBody().write(response);
            exchange.close();
        });
        server.start();

        try {
            String endpoint = "http://127.0.0.1:%d/models/%%s:generateContent".formatted(server.getAddress().getPort());
            GeminiAudioTranslationProvider provider = new GeminiAudioTranslationProvider(
                    HttpClient.newHttpClient(), objectMapper, "test-key", "test-model", endpoint);

            assertEquals("Good morning", provider.transcribe("audio-data".getBytes(StandardCharsets.UTF_8), "audio/wav"));
            JsonNode payload = objectMapper.readTree(requestBody.get());
            JsonNode schema = payload.path("generationConfig").path("responseSchema");
            assertEquals("transcription", schema.path("required").path(0).asText());
            assertFalse(schema.path("properties").has("translation"));
            assertFalse(payload.path("contents").path(0).path("parts").path(0).path("text").asText().contains("Then translate"));
        } finally {
            server.stop(0);
        }
    }

    @Test
    void retriesOnceWhenAudioTranslationIsLatinTransliteration() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        ObjectMapper objectMapper = new ObjectMapper();
        List<String> requests = new java.util.concurrent.CopyOnWriteArrayList<>();
        java.util.concurrent.atomic.AtomicInteger calls = new java.util.concurrent.atomic.AtomicInteger();
        String latin = objectMapper.writeValueAsString(Map.of(
                "transcription", "Good morning", "translation", "sbah lkhir"));
        String arabic = objectMapper.writeValueAsString(Map.of(
                "transcription", "Good morning", "translation", "صباح الخير"));
        server.createContext("/models/test-model:generateContent", exchange -> {
            requests.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            String generatedContent = calls.getAndIncrement() == 0 ? latin : arabic;
            String responseBody = objectMapper.writeValueAsString(Map.of(
                    "candidates", List.of(Map.of("content", Map.of("parts", List.of(Map.of("text", generatedContent)))))));
            byte[] response = responseBody.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            exchange.getResponseBody().write(response);
            exchange.close();
        });
        server.start();

        try {
            String endpoint = "http://127.0.0.1:%d/models/%%s:generateContent".formatted(server.getAddress().getPort());
            GeminiAudioTranslationProvider provider = new GeminiAudioTranslationProvider(
                    HttpClient.newHttpClient(), objectMapper, "test-key", "test-model", endpoint);

            AudioTranslationResponse result = provider.transcribeAndTranslate(
                    "audio-data".getBytes(StandardCharsets.UTF_8), "audio/wav");

            assertEquals("صباح الخير", result.getTranslation());
            assertEquals(2, requests.size());
            String retryPrompt = objectMapper.readTree(requests.get(1))
                    .path("contents").path(0).path("parts").path(0).path("text").asText();
            org.junit.jupiter.api.Assertions.assertTrue(retryPrompt.contains("previous translation was not written in Arabic script"));
        } finally {
            server.stop(0);
        }
    }

}
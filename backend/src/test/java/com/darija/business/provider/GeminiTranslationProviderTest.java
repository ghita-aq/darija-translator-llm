package com.darija.business.provider;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class GeminiTranslationProviderTest {
    @Test
    void requestsArabicScriptDarijaAndKeepsArabicAnswers() throws Exception {
        ObjectMapper objectMapper = new ObjectMapper();
        List<String> requests = new CopyOnWriteArrayList<>();
        HttpServer server = startServer(objectMapper, new String[]{"واش نتا مزيان؟"}, requests);
        try {
            GeminiTranslationProvider provider = providerFor(server, objectMapper);

            assertEquals("واش نتا مزيان؟", provider.translateToDarija("Are you fine?"));
            assertEquals(1, requests.size());
            JsonNode payload = objectMapper.readTree(requests.get(0));
            String prompt = payload.path("contents").path(0).path("parts").path(0).path("text").asText();
            assertTrue(prompt.contains("Arabic script"));
            assertTrue(prompt.contains("Arabizi"));
        } finally {
            server.stop(0);
        }
    }

    @Test
    void retriesOnceWhenGeminiAnswersInLatinTransliteration() throws Exception {
        ObjectMapper objectMapper = new ObjectMapper();
        List<String> requests = new CopyOnWriteArrayList<>();
        HttpServer server = startServer(objectMapper, new String[]{"wach nta mzyan?", "واش نتا مزيان؟"}, requests);
        try {
            GeminiTranslationProvider provider = providerFor(server, objectMapper);

            assertEquals("واش نتا مزيان؟", provider.translateToDarija("Are you fine?"));
            assertEquals(2, requests.size());
            JsonNode retryPayload = objectMapper.readTree(requests.get(1));
            String retryPrompt = retryPayload.path("contents").path(0).path("parts").path(0).path("text").asText();
            assertTrue(retryPrompt.contains("previous answer was not written in Arabic script"));
        } finally {
            server.stop(0);
        }
    }

    private HttpServer startServer(ObjectMapper objectMapper, String[] answers, List<String> requests) throws Exception {
        AtomicInteger calls = new AtomicInteger();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/models/test-model:generateContent", exchange -> {
            requests.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            int call = calls.getAndIncrement();
            String answer = answers[Math.min(call, answers.length - 1)];
            String responseBody = objectMapper.writeValueAsString(Map.of(
                    "candidates", List.of(Map.of(
                            "content", Map.of("parts", List.of(Map.of("text", answer)))))));
            byte[] response = responseBody.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            exchange.getResponseBody().write(response);
            exchange.close();
        });
        server.start();
        return server;
    }

    private GeminiTranslationProvider providerFor(HttpServer server, ObjectMapper objectMapper) {
        String endpoint = "http://127.0.0.1:%d/models/%%s:generateContent".formatted(server.getAddress().getPort());
        return new GeminiTranslationProvider(HttpClient.newHttpClient(), objectMapper, "test-key", "test-model", endpoint);
    }
}

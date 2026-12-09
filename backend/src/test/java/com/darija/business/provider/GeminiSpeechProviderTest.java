package com.darija.business.provider;

import com.darija.business.SpeechAudio;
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

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;

class GeminiSpeechProviderTest {
    @Test
    void asksGeminiTtsForDarijaWaveAudio() throws Exception {
        byte[] wave = new byte[44];
        wave[0] = 'R';
        wave[1] = 'I';
        wave[2] = 'F';
        wave[3] = 'F';
        wave[8] = 'W';
        wave[9] = 'A';
        wave[10] = 'V';
        wave[11] = 'E';

        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        ObjectMapper objectMapper = new ObjectMapper();
        AtomicReference<String> requestBody = new AtomicReference<>();
        String responseBody = objectMapper.writeValueAsString(Map.of(
                "steps", List.of(Map.of(
                        "type", "model_output",
                        "content", List.of(Map.of(
                                "type", "audio",
                                "mime_type", "audio/wav",
                                "data", Base64.getEncoder().encodeToString(wave)))))));
        server.createContext("/interactions", exchange -> {
            requestBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] response = responseBody.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            exchange.getResponseBody().write(response);
            exchange.close();
        });
        server.start();

        try {
            String endpoint = "http://127.0.0.1:%d/interactions".formatted(server.getAddress().getPort());
            GeminiSpeechProvider provider = new GeminiSpeechProvider(
                    HttpClient.newHttpClient(), objectMapper, "test-key",
                    "gemini-3.8-flash-lite-tts", "Kore", endpoint);

            SpeechAudio result = provider.synthesize("واش نتا مزيان؟");

            assertArrayEquals(wave, result.audio());
            assertEquals("audio/wav", result.mimeType());
            JsonNode payload = objectMapper.readTree(requestBody.get());
            assertEquals("gemini-3.8-flash-lite-tts", payload.path("model").asText());
            assertEquals("واش نتا مزيان؟",
                    payload.path("input").path(0).path("content").path(0).path("text").asText());
            assertEquals("Kore", payload.path("generation_config").path("speech_config").path(0).path("voice").asText());
            assertEquals("audio/wav", payload.path("response_format").path("mime_type").asText());
        } finally {
            server.stop(0);
        }
    }
}

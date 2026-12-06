package com.darija.api;

import com.darija.api.model.ErrorResponse;
import com.darija.api.model.AudioTranslationRequest;
import com.darija.api.model.AudioTranslationResponse;
import com.darija.api.model.TranslationRequest;
import com.darija.api.model.TranslationResponse;
import com.darija.service.AudioTranslationProvider;
import com.darija.service.AudioTranslationService;
import com.darija.service.TranslationProvider;
import com.darija.service.TranslationProviderException;
import com.darija.service.TranslationService;
import jakarta.ws.rs.core.Response;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.Base64;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;

class TranslatorResourceTest {
    @Test
    void translatesNonBlankText() {
        TranslatorResource resource = resourceReturning("سلام");

        try (Response response = resource.translate(new TranslationRequest("Hello"))) {
            assertEquals(200, response.getStatus());
            assertEquals("سلام", assertInstanceOf(TranslationResponse.class, response.getEntity()).getTranslation());
        }
    }

    @Test
    void rejectsMissingRequestAndBlankText() {
        TranslatorResource resource = resourceReturning("unused");

        try (Response missing = resource.translate(null);
             Response blank = resource.translate(new TranslationRequest("  "));
             Response missingText = resource.translate(new TranslationRequest(null))) {
            assertEquals(400, missing.getStatus());
            assertEquals("INVALID_INPUT", assertInstanceOf(ErrorResponse.class, missing.getEntity()).getCode());
            assertEquals(400, blank.getStatus());
            assertEquals(400, missingText.getStatus());
        }
    }

    @Test
    void mapsMalformedRequestBodiesToSafeClientError() {
        try (Response response = new BadRequestExceptionMapper().toResponse(new jakarta.ws.rs.BadRequestException())) {
            assertEquals(400, response.getStatus());
            assertEquals("INVALID_REQUEST", assertInstanceOf(ErrorResponse.class, response.getEntity()).getCode());
        }

        try (Response response = new RequestProcessingExceptionMapper().toResponse(
                new jakarta.ws.rs.ProcessingException("malformed request body"))) {
            assertEquals(400, response.getStatus());
            assertEquals("INVALID_REQUEST", assertInstanceOf(ErrorResponse.class, response.getEntity()).getCode());
        }
    }

    @Test
    void reportsProviderFailureWithoutLeakingProviderDetails() {
        TranslationProvider provider = text -> {
            throw new TranslationProviderException("private upstream detail");
        };
        TranslatorResource resource = new TranslatorResource(
                new TranslationService(provider), audioServiceReturning("unused", "unused"));

        try (Response response = resource.translate(new TranslationRequest("Hello"))) {
            assertEquals(502, response.getStatus());
            ErrorResponse error = assertInstanceOf(ErrorResponse.class, response.getEntity());
            assertEquals("TRANSLATION_UNAVAILABLE", error.getCode());
            assertEquals("The translation provider is unavailable.", error.getMessage());
        }
    }

    @Test
    void transcribesAndTranslatesAudio() {
        byte[] audio = "audio-data".getBytes(StandardCharsets.UTF_8);
        TranslatorResource resource = new TranslatorResource(
                new TranslationService(text -> "unused"),
                new AudioTranslationService((submittedAudio, mimeType) -> {
                    assertEquals("audio/wav", mimeType);
                    assertEquals("audio-data", new String(submittedAudio, StandardCharsets.UTF_8));
                    return new AudioTranslationResponse("Good morning", "صباح الخير");
                }));

        try (Response response = resource.translateAudio(new AudioTranslationRequest(
                Base64.getEncoder().encodeToString(audio), "audio/wav"))) {
            assertEquals(200, response.getStatus());
            AudioTranslationResponse result = assertInstanceOf(AudioTranslationResponse.class, response.getEntity());
            assertEquals("Good morning", result.getTranscription());
            assertEquals("صباح الخير", result.getTranslation());
        }
    }

    @Test
    void rejectsMissingMalformedUnsupportedAndOversizedAudio() {
        TranslatorResource resource = new TranslatorResource(
                new TranslationService(text -> "unused"), audioServiceReturning("unused", "unused"));
        String oversizedBase64 = "A".repeat(((10 * 1024 * 1024 + 2) / 3) * 4 + 4);

        try (Response missing = resource.translateAudio(null);
             Response empty = resource.translateAudio(new AudioTranslationRequest("  ", "audio/wav"));
             Response malformed = resource.translateAudio(new AudioTranslationRequest("not-base64!", "audio/wav"));
             Response unsupported = resource.translateAudio(new AudioTranslationRequest("YQ==", "text/plain"));
             Response oversized = resource.translateAudio(new AudioTranslationRequest(oversizedBase64, "audio/wav"))) {
            assertEquals(400, missing.getStatus());
            assertEquals("INVALID_INPUT", assertInstanceOf(ErrorResponse.class, missing.getEntity()).getCode());
            assertEquals(400, empty.getStatus());
            assertEquals(400, malformed.getStatus());
            assertEquals(400, unsupported.getStatus());
            assertEquals("UNSUPPORTED_AUDIO", assertInstanceOf(ErrorResponse.class, unsupported.getEntity()).getCode());
            assertEquals(413, oversized.getStatus());
            assertEquals("AUDIO_TOO_LARGE", assertInstanceOf(ErrorResponse.class, oversized.getEntity()).getCode());
        }
    }

    @Test
    void reportsAudioProviderFailureWithoutLeakingProviderDetails() {
        AudioTranslationProvider provider = (audio, mimeType) -> {
            throw new TranslationProviderException("private upstream detail");
        };
        TranslatorResource resource = new TranslatorResource(
                new TranslationService(text -> "unused"), new AudioTranslationService(provider));

        try (Response response = resource.translateAudio(new AudioTranslationRequest("YQ==", "audio/wav"))) {
            assertEquals(502, response.getStatus());
            ErrorResponse error = assertInstanceOf(ErrorResponse.class, response.getEntity());
            assertEquals("TRANSLATION_UNAVAILABLE", error.getCode());
            assertEquals("The audio translation provider is unavailable.", error.getMessage());
        }
    }

    private TranslatorResource resourceReturning(String translation) {
        return new TranslatorResource(new TranslationService(text -> translation), audioServiceReturning("unused", "unused"));
    }

    private AudioTranslationService audioServiceReturning(String transcription, String translation) {
        return new AudioTranslationService((audio, mimeType) -> new AudioTranslationResponse(transcription, translation));
    }
}
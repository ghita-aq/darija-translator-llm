package com.darija.web;

import com.darija.business.AudioTranslationProvider;
import com.darija.business.AudioTranslationService;
import com.darija.business.AudioTranslationServiceImpl;
import com.darija.business.SpeechAudio;
import com.darija.business.SpeechServiceImpl;
import com.darija.business.TranslationProvider;
import com.darija.business.TranslationServiceImpl;
import com.darija.exceptions.BadRequestExceptionMapper;
import com.darija.exceptions.RequestProcessingExceptionMapper;
import com.darija.exceptions.TranslationProviderException;
import com.darija.models.AudioTranscriptionResponse;
import com.darija.models.AudioTranslationRequest;
import com.darija.models.AudioTranslationResponse;
import com.darija.models.ErrorResponse;
import com.darija.models.TranslationRequest;
import com.darija.models.TranslationResponse;
import jakarta.ws.rs.core.Response;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.Base64;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertFalse;

class BackendControllerTest {
    @Test
    void translatesNonBlankText() {
        BackendController resource = resourceReturning("سلام");

        try (Response response = resource.translate(new TranslationRequest("Hello"))) {
            assertEquals(200, response.getStatus());
            assertEquals("سلام", assertInstanceOf(TranslationResponse.class, response.getEntity()).getTranslation());
        }
    }

    @Test
    void rejectsMissingRequestAndBlankText() {
        BackendController resource = resourceReturning("unused");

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
        BackendController resource = new BackendController(
                new TranslationServiceImpl(provider), audioServiceReturning("unused", "unused"));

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
        BackendController resource = new BackendController(
                new TranslationServiceImpl(text -> "unused"),
                new AudioTranslationServiceImpl((submittedAudio, mimeType) -> {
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
    void transcribesAudioWithoutRequestingATranslation() {
        byte[] audio = "audio-data".getBytes(StandardCharsets.UTF_8);
        AudioTranslationProvider provider = new AudioTranslationProvider() {
            @Override
            public AudioTranslationResponse transcribeAndTranslate(byte[] submittedAudio, String mimeType) {
                throw new AssertionError("Transcription must not invoke translation.");
            }

            @Override
            public String transcribe(byte[] submittedAudio, String mimeType) {
                assertEquals("audio/wav", mimeType);
                assertEquals("audio-data", new String(submittedAudio, StandardCharsets.UTF_8));
                return "Good morning";
            }
        };
        BackendController resource = new BackendController(
                new TranslationServiceImpl(text -> "unused"), new AudioTranslationServiceImpl(provider));

        try (Response response = resource.transcribeAudio(new AudioTranslationRequest(
                Base64.getEncoder().encodeToString(audio), "audio/wav"))) {
            assertEquals(200, response.getStatus());
            assertEquals("Good morning", assertInstanceOf(AudioTranscriptionResponse.class, response.getEntity()).getTranscription());
        }
    }

    @Test
    void rejectsMissingMalformedUnsupportedAndOversizedAudio() {
        BackendController resource = new BackendController(
                new TranslationServiceImpl(text -> "unused"), audioServiceReturning("unused", "unused"));
        String oversizedBase64 = "A".repeat(((10 * 1024 * 1024 + 2) / 3) * 4 + 4);

        try (Response missing = resource.translateAudio(null);
             Response empty = resource.translateAudio(new AudioTranslationRequest("  ", "audio/wav"));
             Response malformed = resource.translateAudio(new AudioTranslationRequest("not-base64!", "audio/wav"));
             Response unsupported = resource.translateAudio(new AudioTranslationRequest("YQ==", "text/plain"));
             Response oversized = resource.translateAudio(new AudioTranslationRequest(oversizedBase64, "audio/wav"));
             Response missingTranscription = resource.transcribeAudio(null);
             Response unsupportedTranscription = resource.transcribeAudio(new AudioTranslationRequest("YQ==", "text/plain"))) {
            assertEquals(400, missing.getStatus());
            assertEquals("INVALID_INPUT", assertInstanceOf(ErrorResponse.class, missing.getEntity()).getCode());
            assertEquals(400, empty.getStatus());
            assertEquals(400, malformed.getStatus());
            assertEquals(400, unsupported.getStatus());
            assertEquals("UNSUPPORTED_AUDIO", assertInstanceOf(ErrorResponse.class, unsupported.getEntity()).getCode());
            assertEquals(413, oversized.getStatus());
            assertEquals("AUDIO_TOO_LARGE", assertInstanceOf(ErrorResponse.class, oversized.getEntity()).getCode());
            assertEquals(400, missingTranscription.getStatus());
            assertEquals(400, unsupportedTranscription.getStatus());
        }
    }

    @Test
    void reportsAudioProviderFailureWithoutLeakingProviderDetails() {
        AudioTranslationProvider provider = (audio, mimeType) -> {
            throw new TranslationProviderException("private upstream detail");
        };
        BackendController resource = new BackendController(
                new TranslationServiceImpl(text -> "unused"), new AudioTranslationServiceImpl(provider));

        try (Response response = resource.translateAudio(new AudioTranslationRequest("YQ==", "audio/wav"))) {
            assertEquals(502, response.getStatus());
            ErrorResponse error = assertInstanceOf(ErrorResponse.class, response.getEntity());
            assertEquals("TRANSLATION_UNAVAILABLE", error.getCode());
            assertEquals("The audio translation provider is unavailable.", error.getMessage());
        }
    }

    @Test
    void reportsTranscriptionProviderFailureWithoutLeakingProviderDetails() {
        AudioTranslationProvider provider = new AudioTranslationProvider() {
            @Override
            public AudioTranslationResponse transcribeAndTranslate(byte[] audio, String mimeType) {
                throw new TranslationProviderException("private upstream detail");
            }

            @Override
            public String transcribe(byte[] audio, String mimeType) {
                throw new TranslationProviderException("private upstream detail");
            }
        };
        BackendController resource = new BackendController(
                new TranslationServiceImpl(text -> "unused"), new AudioTranslationServiceImpl(provider));

        try (Response response = resource.transcribeAudio(new AudioTranslationRequest("YQ==", "audio/wav"))) {
            assertEquals(502, response.getStatus());
            ErrorResponse error = assertInstanceOf(ErrorResponse.class, response.getEntity());
            assertEquals("TRANSCRIPTION_UNAVAILABLE", error.getCode());
            assertEquals("The audio transcription provider is unavailable.", error.getMessage());
            assertFalse(error.getMessage().contains("private upstream detail"));
        }
    }

    @Test
    void doesNotUseCombinedTranslationWhenProviderLacksTranscriptionSupport() {
        AudioTranslationProvider provider = (audio, mimeType) -> {
            throw new AssertionError("A transcription-only request must not invoke combined translation.");
        };
        BackendController resource = new BackendController(
                new TranslationServiceImpl(text -> "unused"), new AudioTranslationServiceImpl(provider));

        try (Response response = resource.transcribeAudio(new AudioTranslationRequest("YQ==", "audio/wav"))) {
            assertEquals(502, response.getStatus());
            ErrorResponse error = assertInstanceOf(ErrorResponse.class, response.getEntity());
            assertEquals("TRANSCRIPTION_UNAVAILABLE", error.getCode());
        }
    }

    @Test
    void synthesizesDarijaSpeechAsWaveAudio() {
        byte[] audio = {'R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'A', 'V', 'E'};
        BackendController resource = new BackendController(
                new TranslationServiceImpl(text -> "unused"),
                audioServiceReturning("unused", "unused"),
                new SpeechServiceImpl(text -> {
                    assertEquals("واش نتا مزيان؟", text);
                    return new SpeechAudio(audio, "audio/wav");
                }));

        try (Response response = resource.synthesizeSpeech(new TranslationRequest("  واش نتا مزيان؟  "))) {
            assertEquals(200, response.getStatus());
            assertEquals("audio/wav", response.getMediaType().toString());
            assertArrayEquals(audio, (byte[]) response.getEntity());
        }
    }

    @Test
    void rejectsBlankOrOversizedSpeechText() {
        BackendController resource = new BackendController(
                new TranslationServiceImpl(text -> "unused"),
                audioServiceReturning("unused", "unused"),
                new SpeechServiceImpl(text -> {
                    throw new AssertionError("Invalid speech text must not reach the provider.");
                }));

        try (Response missing = resource.synthesizeSpeech(null);
             Response blank = resource.synthesizeSpeech(new TranslationRequest(" "));
             Response tooLong = resource.synthesizeSpeech(new TranslationRequest("x".repeat(2001)))) {
            assertEquals(400, missing.getStatus());
            assertEquals(400, blank.getStatus());
            assertEquals("INVALID_INPUT", assertInstanceOf(ErrorResponse.class, blank.getEntity()).getCode());
            assertEquals(400, tooLong.getStatus());
            assertEquals("TEXT_TOO_LONG", assertInstanceOf(ErrorResponse.class, tooLong.getEntity()).getCode());
        }
    }

    @Test
    void reportsSpeechProviderFailureWithoutLeakingProviderDetails() {
        BackendController resource = new BackendController(
                new TranslationServiceImpl(text -> "unused"),
                audioServiceReturning("unused", "unused"),
                new SpeechServiceImpl(text -> {
                    throw new TranslationProviderException("private upstream detail");
                }));

        try (Response response = resource.synthesizeSpeech(new TranslationRequest("واش نتا مزيان؟"))) {
            assertEquals(502, response.getStatus());
            ErrorResponse error = assertInstanceOf(ErrorResponse.class, response.getEntity());
            assertEquals("SPEECH_UNAVAILABLE", error.getCode());
            assertFalse(error.getMessage().contains("private upstream detail"));
        }
    }

    private BackendController resourceReturning(String translation) {
        return new BackendController(new TranslationServiceImpl(text -> translation), audioServiceReturning("unused", "unused"));
    }

    private AudioTranslationService audioServiceReturning(String transcription, String translation) {
        return new AudioTranslationServiceImpl((audio, mimeType) -> new AudioTranslationResponse(transcription, translation));
    }
}
package com.darija.api;

import com.darija.api.model.ErrorResponse;
import com.darija.api.model.TranslationRequest;
import com.darija.api.model.TranslationResponse;
import com.darija.service.TranslationProvider;
import com.darija.service.TranslationProviderException;
import com.darija.service.TranslationService;
import jakarta.ws.rs.core.Response;
import org.junit.jupiter.api.Test;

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
        TranslatorResource resource = new TranslatorResource(new TranslationService(provider));

        try (Response response = resource.translate(new TranslationRequest("Hello"))) {
            assertEquals(502, response.getStatus());
            ErrorResponse error = assertInstanceOf(ErrorResponse.class, response.getEntity());
            assertEquals("TRANSLATION_UNAVAILABLE", error.getCode());
            assertEquals("The translation provider is unavailable.", error.getMessage());
        }
    }

    private TranslatorResource resourceReturning(String translation) {
        return new TranslatorResource(new TranslationService(text -> translation));
    }
}
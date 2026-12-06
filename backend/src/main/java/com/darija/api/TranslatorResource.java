package com.darija.api;

import com.darija.api.model.ErrorResponse;
import com.darija.api.model.AudioTranslationRequest;
import com.darija.api.model.AudioTranslationResponse;
import com.darija.api.model.TranslationRequest;
import com.darija.api.model.TranslationResponse;
import com.darija.security.EnvironmentIdentityStore;
import com.darija.service.AudioTranslationService;
import com.darija.service.TranslationProviderException;
import com.darija.service.TranslationService;
import jakarta.annotation.security.PermitAll;
import jakarta.annotation.security.RolesAllowed;
import jakarta.enterprise.context.Dependent;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.OPTIONS;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

import java.util.Base64;
import java.util.Locale;
import java.util.Set;

@Path("/translate")
@Consumes(MediaType.APPLICATION_JSON)
@Produces(MediaType.APPLICATION_JSON)
@Dependent
@RolesAllowed(EnvironmentIdentityStore.TRANSLATOR_ROLE)
public class TranslatorResource {
    private static final int MAX_AUDIO_BYTES = 10 * 1024 * 1024;
    private static final int MAX_BASE64_AUDIO_LENGTH = ((MAX_AUDIO_BYTES + 2) / 3) * 4;
    private static final Set<String> SUPPORTED_AUDIO_TYPES = Set.of(
            "audio/aac", "audio/aiff", "audio/alaw", "audio/flac", "audio/l16", "audio/m4a",
            "audio/mp3", "audio/mp4", "audio/mpeg", "audio/mulaw", "audio/ogg", "audio/opus",
            "audio/wav", "audio/webm");

    private final TranslationService translationService;
    private final AudioTranslationService audioTranslationService;

    @Inject
    public TranslatorResource(TranslationService translationService, AudioTranslationService audioTranslationService) {
        this.translationService = translationService;
        this.audioTranslationService = audioTranslationService;
    }

    @POST
    public Response translate(TranslationRequest request) {
        if (request == null || request.getText() == null || request.getText().isBlank()) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(new ErrorResponse("INVALID_INPUT", "The 'text' field must not be blank."))
                    .build();
        }

        try {
            return Response.ok(new TranslationResponse(translationService.translate(request.getText()))).build();
        } catch (TranslationProviderException exception) {
            return Response.status(Response.Status.BAD_GATEWAY)
                    .entity(new ErrorResponse("TRANSLATION_UNAVAILABLE", "The translation provider is unavailable."))
                    .build();
        }
    }

    @POST
    @Path("/audio")
    public Response translateAudio(AudioTranslationRequest request) {
        if (request == null || request.getAudioBase64() == null || request.getAudioBase64().isBlank()) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(new ErrorResponse("INVALID_INPUT", "The 'audioBase64' field must not be blank."))
                    .build();
        }

        String mimeType = normalizeMimeType(request.getMimeType());
        if (!SUPPORTED_AUDIO_TYPES.contains(mimeType)) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(new ErrorResponse("UNSUPPORTED_AUDIO", "Use a supported audio file format."))
                    .build();
        }

        String encodedAudio = request.getAudioBase64().trim();
        if (encodedAudio.length() > MAX_BASE64_AUDIO_LENGTH) {
            return audioTooLarge();
        }

        byte[] audio;
        try {
            audio = Base64.getDecoder().decode(encodedAudio);
        } catch (IllegalArgumentException exception) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(new ErrorResponse("INVALID_INPUT", "The 'audioBase64' field must contain valid Base64 data."))
                    .build();
        }
        if (audio.length == 0) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(new ErrorResponse("INVALID_INPUT", "The audio file must not be empty."))
                    .build();
        }
        if (audio.length > MAX_AUDIO_BYTES) {
            return audioTooLarge();
        }

        try {
            return Response.ok(audioTranslationService.transcribeAndTranslate(audio, mimeType)).build();
        } catch (TranslationProviderException exception) {
            return Response.status(Response.Status.BAD_GATEWAY)
                    .entity(new ErrorResponse("TRANSLATION_UNAVAILABLE", "The audio translation provider is unavailable."))
                    .build();
        }
    }

    @OPTIONS
    @PermitAll
    public Response preflight() {
        return Response.noContent().build();
    }

    private String normalizeMimeType(String mimeType) {
        if (mimeType == null) {
            return "";
        }
        int parameterSeparator = mimeType.indexOf(';');
        String baseMimeType = parameterSeparator >= 0 ? mimeType.substring(0, parameterSeparator) : mimeType;
        return baseMimeType.trim().toLowerCase(Locale.ROOT);
    }

    private Response audioTooLarge() {
        return Response.status(413)
                .entity(new ErrorResponse("AUDIO_TOO_LARGE", "Audio files must be 10 MiB or smaller."))
                .build();
    }
}
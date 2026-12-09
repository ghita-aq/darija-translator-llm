package com.darija.web;

import com.darija.business.AudioTranslationService;
import com.darija.business.SpeechAudio;
import com.darija.business.SpeechService;
import com.darija.business.SpeechServiceImpl;
import com.darija.business.TranslationService;
import com.darija.context.EnvironmentIdentityStore;
import com.darija.exceptions.TranslationProviderException;
import com.darija.models.AudioTranscriptionResponse;
import com.darija.models.AudioTranslationRequest;
import com.darija.models.ErrorResponse;
import com.darija.models.TranslationRequest;
import com.darija.models.TranslationResponse;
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

/** REST boundary: validates client input, delegates business work, and returns safe HTTP responses. */
@Path("/translate")
@Consumes(MediaType.APPLICATION_JSON)
@Produces(MediaType.APPLICATION_JSON)
@Dependent
@RolesAllowed(EnvironmentIdentityStore.TRANSLATOR_ROLE)
public class BackendController {
    private static final int MAX_AUDIO_BYTES = 10 * 1024 * 1024;
    private static final int MAX_BASE64_AUDIO_LENGTH = ((MAX_AUDIO_BYTES + 2) / 3) * 4;
    private static final int MAX_SPEECH_CHARACTERS = 2000;
    private static final Set<String> SUPPORTED_AUDIO_TYPES = Set.of(
            "audio/aac", "audio/aiff", "audio/alaw", "audio/flac", "audio/l16", "audio/m4a",
            "audio/mp3", "audio/mp4", "audio/mpeg", "audio/mulaw", "audio/ogg", "audio/opus",
            "audio/wav", "audio/webm");

    private final TranslationService translationService;
    private final AudioTranslationService audioTranslationService;
    private final SpeechService speechService;

    @Inject
    public BackendController(TranslationService translationService, AudioTranslationService audioTranslationService,
                             SpeechService speechService) {
        this.translationService = translationService;
        this.audioTranslationService = audioTranslationService;
        this.speechService = speechService;
    }

    BackendController(TranslationService translationService, AudioTranslationService audioTranslationService) {
        this(translationService, audioTranslationService, new SpeechServiceImpl(text -> {
            throw new TranslationProviderException("Speech is not configured for this test resource.");
        }));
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
        ValidatedAudioRequest audioRequest = validateAudioRequest(request);
        if (audioRequest.error() != null) {
            return audioRequest.error();
        }

        try {
            return Response.ok(audioTranslationService.transcribeAndTranslate(audioRequest.audio(), audioRequest.mimeType())).build();
        } catch (TranslationProviderException exception) {
            return Response.status(Response.Status.BAD_GATEWAY)
                    .entity(new ErrorResponse("TRANSLATION_UNAVAILABLE", "The audio translation provider is unavailable."))
                    .build();
        }
    }

    @POST
    @Path("/audio/transcription")
    // This route returns editable transcript text without translating it.
    public Response transcribeAudio(AudioTranslationRequest request) {
        ValidatedAudioRequest audioRequest = validateAudioRequest(request);
        if (audioRequest.error() != null) {
            return audioRequest.error();
        }

        try {
            String transcription = audioTranslationService.transcribe(audioRequest.audio(), audioRequest.mimeType());
            if (transcription == null || transcription.isBlank()) {
                throw new TranslationProviderException("The audio transcription provider returned no text.");
            }
            return Response.ok(new AudioTranscriptionResponse(transcription.trim())).build();
        } catch (TranslationProviderException exception) {
            return Response.status(Response.Status.BAD_GATEWAY)
                    .entity(new ErrorResponse("TRANSCRIPTION_UNAVAILABLE", "The audio transcription provider is unavailable."))
                    .build();
        }
    }

    @POST
    @Path("/speech")
    @Produces("audio/wav")
    public Response synthesizeSpeech(TranslationRequest request) {
        if (request == null || request.getText() == null || request.getText().isBlank()) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .type(MediaType.APPLICATION_JSON_TYPE)
                    .entity(new ErrorResponse("INVALID_INPUT", "The 'text' field must not be blank."))
                    .build();
        }

        String text = request.getText().trim();
        if (text.codePointCount(0, text.length()) > MAX_SPEECH_CHARACTERS) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .type(MediaType.APPLICATION_JSON_TYPE)
                    .entity(new ErrorResponse("TEXT_TOO_LONG", "Speech text must be 2000 characters or fewer."))
                    .build();
        }

        try {
            SpeechAudio speech = speechService.synthesize(text);
            return Response.ok(speech.audio(), speech.mimeType())
                    .header("Cache-Control", "no-store")
                    .build();
        } catch (TranslationProviderException exception) {
            return Response.status(Response.Status.BAD_GATEWAY)
                    .type(MediaType.APPLICATION_JSON_TYPE)
                    .entity(new ErrorResponse("SPEECH_UNAVAILABLE", "The speech provider is unavailable."))
                    .build();
        }
    }

    // Decode and validate audio once here so all audio endpoints enforce the same limits and formats.
    private ValidatedAudioRequest validateAudioRequest(AudioTranslationRequest request) {
        if (request == null || request.getAudioBase64() == null || request.getAudioBase64().isBlank()) {
            return invalidAudioRequest(Response.Status.BAD_REQUEST.getStatusCode(), "INVALID_INPUT",
                    "The 'audioBase64' field must not be blank.");
        }

        String mimeType = normalizeMimeType(request.getMimeType());
        if (!SUPPORTED_AUDIO_TYPES.contains(mimeType)) {
            return invalidAudioRequest(Response.Status.BAD_REQUEST.getStatusCode(), "UNSUPPORTED_AUDIO",
                    "Use a supported audio file format.");
        }

        String encodedAudio = request.getAudioBase64().trim();
        if (encodedAudio.length() > MAX_BASE64_AUDIO_LENGTH) {
            return new ValidatedAudioRequest(null, null, audioTooLarge());
        }

        byte[] audio;
        try {
            audio = Base64.getDecoder().decode(encodedAudio);
        } catch (IllegalArgumentException exception) {
            return invalidAudioRequest(Response.Status.BAD_REQUEST.getStatusCode(), "INVALID_INPUT",
                    "The 'audioBase64' field must contain valid Base64 data.");
        }
        if (audio.length == 0) {
            return invalidAudioRequest(Response.Status.BAD_REQUEST.getStatusCode(), "INVALID_INPUT",
                    "The audio file must not be empty.");
        }
        if (audio.length > MAX_AUDIO_BYTES) {
            return new ValidatedAudioRequest(null, null, audioTooLarge());
        }

        return new ValidatedAudioRequest(audio, mimeType, null);
    }

    private ValidatedAudioRequest invalidAudioRequest(int status, String code, String message) {
        Response error = Response.status(status).entity(new ErrorResponse(code, message)).build();
        return new ValidatedAudioRequest(null, null, error);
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

    private record ValidatedAudioRequest(byte[] audio, String mimeType, Response error) {
    }
}
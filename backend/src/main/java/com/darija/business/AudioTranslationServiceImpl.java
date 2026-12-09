package com.darija.business;

import com.darija.models.AudioTranslationResponse;
import jakarta.enterprise.context.Dependent;
import jakarta.inject.Inject;

/** Default application service that delegates audio work to its provider adapter. */
@Dependent
public class AudioTranslationServiceImpl implements AudioTranslationService {
    private final AudioTranslationProvider audioTranslationProvider;

    @Inject
    public AudioTranslationServiceImpl(AudioTranslationProvider audioTranslationProvider) {
        this.audioTranslationProvider = audioTranslationProvider;
    }

    @Override
    public AudioTranslationResponse transcribeAndTranslate(byte[] audio, String mimeType) {
        return audioTranslationProvider.transcribeAndTranslate(audio, mimeType);
    }

    @Override
    public String transcribe(byte[] audio, String mimeType) {
        return audioTranslationProvider.transcribe(audio, mimeType);
    }
}
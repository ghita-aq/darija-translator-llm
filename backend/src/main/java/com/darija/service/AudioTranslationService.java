package com.darija.service;

import com.darija.api.model.AudioTranslationResponse;
import jakarta.enterprise.context.Dependent;
import jakarta.inject.Inject;

@Dependent
public class AudioTranslationService {
    private final AudioTranslationProvider audioTranslationProvider;

    @Inject
    public AudioTranslationService(AudioTranslationProvider audioTranslationProvider) {
        this.audioTranslationProvider = audioTranslationProvider;
    }

    public AudioTranslationResponse transcribeAndTranslate(byte[] audio, String mimeType) {
        return audioTranslationProvider.transcribeAndTranslate(audio, mimeType);
    }
}
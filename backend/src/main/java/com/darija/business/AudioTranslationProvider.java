package com.darija.business;

import com.darija.exceptions.TranslationProviderException;
import com.darija.models.AudioTranslationResponse;

/** Adapter contract for provider operations that accept recorded audio. */
public interface AudioTranslationProvider {
    AudioTranslationResponse transcribeAndTranslate(byte[] audio, String mimeType);

    default String transcribe(byte[] audio, String mimeType) {
        throw new TranslationProviderException("Audio transcription is not supported by this provider.");
    }
}
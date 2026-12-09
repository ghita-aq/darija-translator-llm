package com.darija.business;

import com.darija.models.AudioTranslationResponse;

/** Application contract for combined audio translation and transcript-only requests. */
public interface AudioTranslationService {
    AudioTranslationResponse transcribeAndTranslate(byte[] audio, String mimeType);

    String transcribe(byte[] audio, String mimeType);
}
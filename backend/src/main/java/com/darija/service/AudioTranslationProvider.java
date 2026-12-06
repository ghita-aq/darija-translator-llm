package com.darija.service;

import com.darija.api.model.AudioTranslationResponse;

public interface AudioTranslationProvider {
    AudioTranslationResponse transcribeAndTranslate(byte[] audio, String mimeType);
}
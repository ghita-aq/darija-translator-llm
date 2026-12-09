package com.darija.business;

import jakarta.enterprise.context.Dependent;
import jakarta.inject.Inject;

/** Default application service that delegates speech synthesis to its provider adapter. */
@Dependent
public class SpeechServiceImpl implements SpeechService {
    private final SpeechProvider speechProvider;

    @Inject
    public SpeechServiceImpl(SpeechProvider speechProvider) {
        this.speechProvider = speechProvider;
    }

    @Override
    public SpeechAudio synthesize(String text) {
        return speechProvider.synthesize(text);
    }
}

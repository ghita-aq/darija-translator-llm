package com.darija.business;

/** Adapter contract for provider-generated speech audio. */
public interface SpeechProvider {
    SpeechAudio synthesize(String text);
}

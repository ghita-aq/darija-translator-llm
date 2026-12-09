package com.darija.business;

/** Application contract for converting Darija text into playable audio. */
public interface SpeechService {
    SpeechAudio synthesize(String text);
}
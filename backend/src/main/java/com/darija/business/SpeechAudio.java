package com.darija.business;

/** Audio bytes plus the MIME type needed by an HTTP client to play them. */
public record SpeechAudio(byte[] audio, String mimeType) {
}

package com.darija.models;

/** JSON response body for transcription-only requests. */
public class AudioTranscriptionResponse {
    private String transcription;

    public AudioTranscriptionResponse() {
    }

    public AudioTranscriptionResponse(String transcription) {
        this.transcription = transcription;
    }

    public String getTranscription() {
        return transcription;
    }

    public void setTranscription(String transcription) {
        this.transcription = transcription;
    }
}
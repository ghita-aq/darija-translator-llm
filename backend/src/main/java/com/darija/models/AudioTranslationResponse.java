package com.darija.models;

/** JSON response body containing both recognized source speech and its Darija translation. */
public class AudioTranslationResponse {
    private String transcription;
    private String translation;

    public AudioTranslationResponse() {
    }

    public AudioTranslationResponse(String transcription, String translation) {
        this.transcription = transcription;
        this.translation = translation;
    }

    public String getTranscription() {
        return transcription;
    }

    public void setTranscription(String transcription) {
        this.transcription = transcription;
    }

    public String getTranslation() {
        return translation;
    }

    public void setTranslation(String translation) {
        this.translation = translation;
    }
}
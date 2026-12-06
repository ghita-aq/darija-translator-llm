package com.darija.api.model;

public class AudioTranslationRequest {
    private String audioBase64;
    private String mimeType;

    public AudioTranslationRequest() {
    }

    public AudioTranslationRequest(String audioBase64, String mimeType) {
        this.audioBase64 = audioBase64;
        this.mimeType = mimeType;
    }

    public String getAudioBase64() {
        return audioBase64;
    }

    public void setAudioBase64(String audioBase64) {
        this.audioBase64 = audioBase64;
    }

    public String getMimeType() {
        return mimeType;
    }

    public void setMimeType(String mimeType) {
        this.mimeType = mimeType;
    }
}
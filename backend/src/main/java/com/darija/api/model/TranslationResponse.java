package com.darija.api.model;

public class TranslationResponse {
    private String translation;

    public TranslationResponse() {
    }

    public TranslationResponse(String translation) {
        this.translation = translation;
    }

    public String getTranslation() {
        return translation;
    }

    public void setTranslation(String translation) {
        this.translation = translation;
    }
}
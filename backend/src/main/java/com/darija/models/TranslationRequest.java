package com.darija.models;

/** JSON request body for text translation and speech synthesis. */
public class TranslationRequest {
    private String text;

    public TranslationRequest() {
    }

    public TranslationRequest(String text) {
        this.text = text;
    }

    public String getText() {
        return text;
    }

    public void setText(String text) {
        this.text = text;
    }
}
package com.darija.service;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;

@ApplicationScoped
public class TranslationService {
    private final TranslationProvider translationProvider;

    @Inject
    public TranslationService(TranslationProvider translationProvider) {
        this.translationProvider = translationProvider;
    }

    public String translate(String text) {
        return translationProvider.translateToDarija(text);
    }
}
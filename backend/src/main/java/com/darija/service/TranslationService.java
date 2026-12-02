package com.darija.service;

import jakarta.enterprise.context.Dependent;
import jakarta.inject.Inject;

@Dependent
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
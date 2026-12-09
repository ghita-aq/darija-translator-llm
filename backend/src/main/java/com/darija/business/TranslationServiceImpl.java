package com.darija.business;

import jakarta.enterprise.context.Dependent;
import jakarta.inject.Inject;

/** Default application service that delegates text translation to its provider adapter. */
@Dependent
public class TranslationServiceImpl implements TranslationService {
    private final TranslationProvider translationProvider;

    @Inject
    public TranslationServiceImpl(TranslationProvider translationProvider) {
        this.translationProvider = translationProvider;
    }

    @Override
    public String translate(String text) {
        return translationProvider.translateToDarija(text);
    }
}
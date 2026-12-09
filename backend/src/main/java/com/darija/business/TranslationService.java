package com.darija.business;

/** Application contract for translating text without exposing the chosen provider to REST code. */
public interface TranslationService {
    String translate(String text);
}
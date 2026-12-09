package com.darija.business;

/** Adapter contract implemented by an external text-translation provider. */
public interface TranslationProvider {
    String translateToDarija(String text);
}
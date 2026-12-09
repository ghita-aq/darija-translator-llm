package com.darija.exceptions;

/** Signals an upstream translation or speech-provider failure for safe handling at the API boundary. */
public class TranslationProviderException extends RuntimeException {
    public TranslationProviderException(String message) {
        super(message);
    }

    public TranslationProviderException(String message, Throwable cause) {
        super(message, cause);
    }
}
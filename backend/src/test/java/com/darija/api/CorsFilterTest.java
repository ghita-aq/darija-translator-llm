package com.darija.api;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CorsFilterTest {
    @Test
    void allowsOnlyExplicitlyConfiguredOrigins() {
        CorsFilter filter = new CorsFilter("chrome-extension://abc123, https://client.example");

        assertTrue(filter.allowsOrigin("chrome-extension://abc123"));
        assertTrue(filter.allowsOrigin("https://client.example"));
        assertFalse(filter.allowsOrigin("https://untrusted.example"));
        assertFalse(filter.allowsOrigin("*"));
        assertFalse(filter.allowsOrigin(null));
    }

    @Test
    void deniesOriginsWhenNoAllowlistIsConfigured() {
        CorsFilter filter = new CorsFilter(" ");

        assertFalse(filter.allowsOrigin("chrome-extension://abc123"));
    }
}
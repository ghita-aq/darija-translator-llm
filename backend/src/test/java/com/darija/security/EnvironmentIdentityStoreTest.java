package com.darija.security;

import jakarta.security.enterprise.credential.UsernamePasswordCredential;
import jakarta.security.enterprise.identitystore.CredentialValidationResult;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class EnvironmentIdentityStoreTest {
    @Test
    void acceptsConfiguredCredentialsAndGrantsTranslatorRole() {
        EnvironmentIdentityStore store = new EnvironmentIdentityStore("translator-user", "secret-password");

        CredentialValidationResult result = store.validate(
                new UsernamePasswordCredential("translator-user", "secret-password"));

        assertEquals(CredentialValidationResult.Status.VALID, result.getStatus());
        assertEquals("translator-user", result.getCallerPrincipal().getName());
        assertEquals("translator", result.getCallerGroups().iterator().next());
    }

    @Test
    void rejectsIncorrectCredentials() {
        EnvironmentIdentityStore store = new EnvironmentIdentityStore("translator-user", "secret-password");

        CredentialValidationResult result = store.validate(
                new UsernamePasswordCredential("translator-user", "wrong-password"));

        assertEquals(CredentialValidationResult.Status.INVALID, result.getStatus());
    }

    @Test
    void failsClosedWhenServerCredentialsAreNotConfigured() {
        EnvironmentIdentityStore store = new EnvironmentIdentityStore(null, null);

        CredentialValidationResult result = store.validate(
                new UsernamePasswordCredential("translator-user", "secret-password"));

        assertEquals(CredentialValidationResult.Status.INVALID, result.getStatus());
    }
}
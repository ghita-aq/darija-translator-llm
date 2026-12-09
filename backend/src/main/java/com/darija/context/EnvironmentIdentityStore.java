package com.darija.context;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.security.enterprise.credential.Credential;
import jakarta.security.enterprise.credential.UsernamePasswordCredential;
import jakarta.security.enterprise.identitystore.CredentialValidationResult;
import jakarta.security.enterprise.identitystore.IdentityStore;

import java.util.Set;

/** Validates API Basic-auth credentials against server environment variables. */
@ApplicationScoped
public class EnvironmentIdentityStore implements IdentityStore {
    public static final String TRANSLATOR_ROLE = "translator";

    private final String username;
    private final String password;

    public EnvironmentIdentityStore() {
        this(System.getenv("API_USERNAME"), System.getenv("API_PASSWORD"));
    }

    EnvironmentIdentityStore(String username, String password) {
        this.username = username;
        this.password = password;
    }

    @Override
    public CredentialValidationResult validate(Credential credential) {
        if (!(credential instanceof UsernamePasswordCredential usernamePasswordCredential)) {
            return CredentialValidationResult.NOT_VALIDATED_RESULT;
        }
        if (username == null || username.isBlank() || password == null || password.isBlank()) {
            return CredentialValidationResult.INVALID_RESULT;
        }
        if (usernamePasswordCredential.compareTo(username, password)) {
            return new CredentialValidationResult(username, Set.of(TRANSLATOR_ROLE));
        }
        return CredentialValidationResult.INVALID_RESULT;
    }
}
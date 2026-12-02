package com.darija.api;

import com.darija.api.model.ErrorResponse;
import com.darija.api.model.TranslationRequest;
import com.darija.api.model.TranslationResponse;
import com.darija.security.EnvironmentIdentityStore;
import com.darija.service.TranslationProviderException;
import com.darija.service.TranslationService;
import jakarta.annotation.security.PermitAll;
import jakarta.annotation.security.RolesAllowed;
import jakarta.enterprise.context.Dependent;
import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.OPTIONS;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

@Path("/translate")
@Consumes(MediaType.APPLICATION_JSON)
@Produces(MediaType.APPLICATION_JSON)
@Dependent
@RolesAllowed(EnvironmentIdentityStore.TRANSLATOR_ROLE)
public class TranslatorResource {
    private final TranslationService translationService;

    @Inject
    public TranslatorResource(TranslationService translationService) {
        this.translationService = translationService;
    }

    @POST
    public Response translate(TranslationRequest request) {
        if (request == null || request.getText() == null || request.getText().isBlank()) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(new ErrorResponse("INVALID_INPUT", "The 'text' field must not be blank."))
                    .build();
        }

        try {
            return Response.ok(new TranslationResponse(translationService.translate(request.getText()))).build();
        } catch (TranslationProviderException exception) {
            return Response.status(Response.Status.BAD_GATEWAY)
                    .entity(new ErrorResponse("TRANSLATION_UNAVAILABLE", "The translation provider is unavailable."))
                    .build();
        }
    }

    @OPTIONS
    @PermitAll
    public Response preflight() {
        return Response.noContent().build();
    }
}
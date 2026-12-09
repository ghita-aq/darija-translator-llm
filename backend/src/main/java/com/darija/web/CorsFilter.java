package com.darija.web;

import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.annotation.WebFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import java.io.IOException;
import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

/** Adds browser access headers only for origins explicitly allowed by server configuration. */
@WebFilter(urlPatterns = "/*")
public class CorsFilter implements Filter {
    private final Set<String> allowedOrigins;

    public CorsFilter() {
        this(System.getenv("CORS_ALLOWED_ORIGINS"));
    }

    CorsFilter(String configuredOrigins) {
        if (configuredOrigins == null || configuredOrigins.isBlank()) {
            this.allowedOrigins = Set.of();
        } else {
            this.allowedOrigins = Arrays.stream(configuredOrigins.split(","))
                    .map(String::trim)
                    .filter(origin -> !origin.isEmpty())
                    .collect(Collectors.toUnmodifiableSet());
        }
    }

    @Override
    public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain)
            throws IOException, ServletException {
        if (!(request instanceof HttpServletRequest httpRequest)
                || !(response instanceof HttpServletResponse httpResponse)) {
            chain.doFilter(request, response);
            return;
        }

        String origin = httpRequest.getHeader("Origin");
        if (allowsOrigin(origin)) {
            addHeaders(httpResponse, origin);
            if ("OPTIONS".equalsIgnoreCase(httpRequest.getMethod())
                    && "POST".equalsIgnoreCase(httpRequest.getHeader("Access-Control-Request-Method"))) {
                httpResponse.setStatus(HttpServletResponse.SC_NO_CONTENT);
                return;
            }
        }
        chain.doFilter(request, response);
    }

    boolean allowsOrigin(String origin) {
        return origin != null && allowedOrigins.contains(origin);
    }

    private void addHeaders(HttpServletResponse response, String origin) {
        response.setHeader("Access-Control-Allow-Origin", origin);
        response.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
        response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
        response.setHeader("Vary", "Origin");
    }
}
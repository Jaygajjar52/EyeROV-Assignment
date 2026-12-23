package com.eyerov.tracker.auth;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.cors")
public record CorsProperties(List<String> allowedOrigins) {

    public CorsProperties {
        allowedOrigins = allowedOrigins == null
                ? List.of()
                : allowedOrigins.stream()
                        .filter(origin -> origin != null && !origin.isBlank())
                        .map(String::trim)
                        .toList();
        if (allowedOrigins.isEmpty()) {
            throw new IllegalArgumentException(
                    "CORS_ALLOWED_ORIGINS must contain at least one origin.");
        }
    }
}

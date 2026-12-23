package com.eyerov.tracker.auth;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.security")
public record JwtProperties(String issuer, Duration ttl, String secret) {

    public JwtProperties {
        if (issuer == null || issuer.isBlank()) {
            throw new IllegalArgumentException("app.security.issuer (JWT_ISSUER) must not be blank.");
        }
        if (ttl == null || ttl.isZero() || ttl.isNegative()) {
            throw new IllegalArgumentException("app.security.ttl (JWT_TTL) must be a positive duration.");
        }
        if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalArgumentException(
                    "app.security.secret (JWT_SECRET) must be at least 32 UTF-8 bytes for HS256.");
        }
    }
}

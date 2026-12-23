package com.eyerov.tracker.auth;

import java.time.Instant;

public record IssuedToken(String value, Instant expiresAt) {
}

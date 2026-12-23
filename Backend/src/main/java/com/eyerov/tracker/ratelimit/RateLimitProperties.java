package com.eyerov.tracker.ratelimit;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.rate-limit")
public record RateLimitProperties(
        boolean enabled, boolean trustProxy, Limit login, Limit api) {

    public RateLimitProperties {
        if (login == null) {
            throw new IllegalArgumentException("app.rate-limit.login must be configured.");
        }
        if (api == null) {
            throw new IllegalArgumentException("app.rate-limit.api must be configured.");
        }
    }

    public record Limit(int capacity, Duration period) {

        public Limit {
            if (capacity < 1) {
                throw new IllegalArgumentException("Rate limit capacity must be at least 1.");
            }
            if (period == null || period.isZero() || period.isNegative()) {
                throw new IllegalArgumentException("Rate limit period must be a positive duration.");
            }
        }
    }
}

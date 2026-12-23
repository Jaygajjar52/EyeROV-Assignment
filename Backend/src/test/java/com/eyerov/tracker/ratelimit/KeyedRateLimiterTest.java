package com.eyerov.tracker.ratelimit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.bucket4j.Bandwidth;
import java.time.Duration;
import org.junit.jupiter.api.Test;

class KeyedRateLimiterTest {

    private static final Bandwidth ONE_PER_SECOND = Bandwidth.builder()
            .capacity(1)
            .refillGreedy(1, Duration.ofSeconds(1))
            .build();

    @Test
    void consumesTokensPerKeyAndReportsRetryAfter() {
        KeyedRateLimiter limiter = new KeyedRateLimiter(10, Duration.ofMinutes(1));

        KeyedRateLimiter.Decision first = limiter.tryConsume("client-a", ONE_PER_SECOND);
        KeyedRateLimiter.Decision second = limiter.tryConsume("client-a", ONE_PER_SECOND);
        KeyedRateLimiter.Decision otherClient = limiter.tryConsume("client-b", ONE_PER_SECOND);

        assertThat(first.consumed()).isTrue();
        assertThat(first.remainingTokens()).isZero();
        assertThat(second.consumed()).isFalse();
        assertThat(second.remainingTokens()).isZero();
        assertThat(second.retryAfterSeconds()).isBetween(1L, 2L);
        assertThat(otherClient.consumed()).isTrue();
        assertThat(limiter.size()).isEqualTo(2);
    }

    @Test
    void boundsTheNumberOfTrackedKeys() {
        KeyedRateLimiter limiter = new KeyedRateLimiter(2, Duration.ofMinutes(10));

        assertThat(limiter.tryConsume("first", ONE_PER_SECOND).consumed()).isTrue();
        assertThat(limiter.tryConsume("second", ONE_PER_SECOND).consumed()).isTrue();
        assertThat(limiter.tryConsume("third", ONE_PER_SECOND).consumed()).isTrue();

        assertThat(limiter.size()).isLessThanOrEqualTo(2);
        // The oldest key was evicted and starts with a fresh bucket.
        assertThat(limiter.tryConsume("first", ONE_PER_SECOND).consumed()).isTrue();
    }

    @Test
    void rejectsInvalidConfiguration() {
        assertThatThrownBy(() -> new KeyedRateLimiter(0, Duration.ofMinutes(1)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new KeyedRateLimiter(10, Duration.ZERO))
                .isInstanceOf(IllegalArgumentException.class);
    }
}

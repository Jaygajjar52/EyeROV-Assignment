package com.eyerov.tracker.ratelimit;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.ConsumptionProbe;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

/**
 * In-memory Bucket4j bucket store keyed by client identifier, bounded by a maximum number of keys
 * and an idle time-to-live so hostile clients creating many unique keys cannot grow it without
 * bound. Buckets are local to this application instance; distributed limiting would require a
 * shared Bucket4j backend.
 */
public class KeyedRateLimiter {

    private static final long EVICTION_CHECK_INTERVAL_NANOS = Duration.ofSeconds(1).toNanos();

    private final ConcurrentHashMap<String, Entry> entries = new ConcurrentHashMap<>();
    private final int maxKeys;
    private final long idleTtlNanos;
    private final Object evictionLock = new Object();
    private final AtomicReference<Long> lastEvictionNanos = new AtomicReference<>();

    public KeyedRateLimiter(int maxKeys, Duration idleTtl) {
        if (maxKeys < 1) {
            throw new IllegalArgumentException("maxKeys must be at least 1.");
        }
        if (idleTtl == null || idleTtl.isZero() || idleTtl.isNegative()) {
            throw new IllegalArgumentException("idleTtl must be a positive duration.");
        }
        this.maxKeys = maxKeys;
        this.idleTtlNanos = idleTtl.toNanos();
    }

    public Decision tryConsume(String key, Bandwidth bandwidth) {
        long now = System.nanoTime();
        Entry entry = entries.compute(key, (ignored, existing) -> {
            if (existing == null) {
                return new Entry(Bucket.builder().addLimit(bandwidth).build(), now);
            }
            existing.lastAccessNanos = now;
            return existing;
        });

        ConsumptionProbe probe = entry.bucket.tryConsumeAndReturnRemaining(1);
        maybeEvict(now);

        if (probe.isConsumed()) {
            return new Decision(true, probe.getRemainingTokens(), 0);
        }
        long waitNanos = probe.getNanosToWaitForRefill();
        long retryAfterSeconds =
                waitNanos <= 0 ? 1 : Math.max(1, (waitNanos + 999_999_999L) / 1_000_000_000L);
        return new Decision(false, 0, retryAfterSeconds);
    }

    int size() {
        return entries.size();
    }

    private void maybeEvict(long now) {
        if (entries.size() <= maxKeys) {
            return;
        }
        Long previousCheck = lastEvictionNanos.get();
        if (previousCheck != null && now - previousCheck < EVICTION_CHECK_INTERVAL_NANOS) {
            return;
        }
        if (!lastEvictionNanos.compareAndSet(previousCheck, now)) {
            return;
        }
        synchronized (evictionLock) {
            if (entries.size() <= maxKeys) {
                return;
            }
            entries.entrySet().removeIf(item -> now - item.getValue().lastAccessNanos > idleTtlNanos);
            while (entries.size() > maxKeys) {
                String oldestKey = null;
                long oldestAccess = Long.MAX_VALUE;
                for (Map.Entry<String, Entry> item : entries.entrySet()) {
                    long access = item.getValue().lastAccessNanos;
                    if (oldestKey == null || access < oldestAccess) {
                        oldestKey = item.getKey();
                        oldestAccess = access;
                    }
                }
                if (oldestKey == null) {
                    return;
                }
                entries.remove(oldestKey);
            }
        }
    }

    private static final class Entry {
        private final Bucket bucket;
        private volatile long lastAccessNanos;

        private Entry(Bucket bucket, long lastAccessNanos) {
            this.bucket = bucket;
            this.lastAccessNanos = lastAccessNanos;
        }
    }

    public record Decision(boolean consumed, long remainingTokens, long retryAfterSeconds) {
    }
}

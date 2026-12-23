package com.eyerov.tracker.ratelimit;

import com.eyerov.tracker.common.ApiProblem;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.bucket4j.Bandwidth;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Applies Bucket4j token-bucket rate limits to {@code /api/**}. Login attempts use a strict bucket
 * keyed by the client address; other API calls use a general bucket keyed by the authenticated
 * username, falling back to the client address for unauthenticated calls. Runs inside the Spring
 * Security filter chain after bearer-token authentication so the authenticated user is available.
 */
public class RateLimitFilter extends OncePerRequestFilter {

    private static final String LOGIN_PATH = "/api/auth/login";
    private static final int MAX_KEYS = 10_000;
    private static final Duration IDLE_TTL = Duration.ofMinutes(10);

    private final RateLimitProperties properties;
    private final ObjectMapper objectMapper;
    private final KeyedRateLimiter limiter;
    private final Bandwidth loginBandwidth;
    private final Bandwidth apiBandwidth;

    public RateLimitFilter(RateLimitProperties properties, ObjectMapper objectMapper) {
        this(properties, objectMapper, new KeyedRateLimiter(MAX_KEYS, IDLE_TTL));
    }

    RateLimitFilter(
            RateLimitProperties properties,
            ObjectMapper objectMapper,
            KeyedRateLimiter limiter) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.limiter = limiter;
        this.loginBandwidth = bandwidth(properties.login());
        this.apiBandwidth = bandwidth(properties.api());
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        if (!properties.enabled() || "OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        return !request.getRequestURI().startsWith("/api/");
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {
        boolean loginRequest = isLoginRequest(request);
        String clientAddress = clientAddress(request);

        String key;
        Bandwidth bandwidth;
        if (loginRequest) {
            key = "login:ip:" + clientAddress;
            bandwidth = loginBandwidth;
        } else {
            String username = authenticatedUsername();
            key = username != null ? "api:user:" + username : "api:ip:" + clientAddress;
            bandwidth = apiBandwidth;
        }

        KeyedRateLimiter.Decision decision = limiter.tryConsume(key, bandwidth);
        if (!decision.consumed()) {
            writeRateLimitedProblem(request, response, loginRequest, decision.retryAfterSeconds());
            return;
        }
        filterChain.doFilter(request, response);
    }

    private void writeRateLimitedProblem(
            HttpServletRequest request,
            HttpServletResponse response,
            boolean loginRequest,
            long retryAfterSeconds) throws IOException {
        long retryAfter = Math.max(1, retryAfterSeconds);
        String detail = loginRequest
                ? "Too many login attempts. Try again in " + describeSeconds(retryAfter) + "."
                : "Rate limit exceeded. Try again in " + describeSeconds(retryAfter) + ".";

        Map<String, Object> problem = new LinkedHashMap<>();
        problem.put("type", ApiProblem.RATE_LIMIT_EXCEEDED.toString());
        problem.put("title", HttpStatus.TOO_MANY_REQUESTS.getReasonPhrase());
        problem.put("status", HttpStatus.TOO_MANY_REQUESTS.value());
        problem.put("detail", detail);
        if (request.getRequestURI() != null && !request.getRequestURI().isBlank()) {
            problem.put("instance", request.getRequestURI());
        }

        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(retryAfter));
        objectMapper.writeValue(response.getOutputStream(), problem);
    }

    /**
     * Uses the reverse proxy's {@code X-Real-IP} header only when explicitly trusted. The nginx
     * front end overwrites this header with the actual peer address, so clients cannot spoof it.
     */
    private String clientAddress(HttpServletRequest request) {
        if (properties.trustProxy()) {
            String realIp = request.getHeader("X-Real-IP");
            if (realIp != null && !realIp.isBlank() && realIp.length() <= 64) {
                return realIp.trim();
            }
        }
        String remoteAddress = request.getRemoteAddr();
        return remoteAddress == null || remoteAddress.isBlank() ? "unknown" : remoteAddress;
    }

    private static boolean isLoginRequest(HttpServletRequest request) {
        return "POST".equalsIgnoreCase(request.getMethod())
                && LOGIN_PATH.equals(request.getRequestURI());
    }

    private static String authenticatedUsername() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {
            return null;
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof Jwt jwt) {
            String username = jwt.getClaimAsString("username");
            if (username != null && !username.isBlank()) {
                return username;
            }
            return jwt.getSubject();
        }
        String name = authentication.getName();
        return name == null || name.isBlank() ? null : name;
    }

    private static Bandwidth bandwidth(RateLimitProperties.Limit limit) {
        return Bandwidth.builder()
                .capacity(limit.capacity())
                .refillGreedy(limit.capacity(), limit.period())
                .build();
    }

    private static String describeSeconds(long seconds) {
        return seconds == 1 ? "1 second" : seconds + " seconds";
    }
}

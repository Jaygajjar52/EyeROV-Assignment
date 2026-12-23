package com.eyerov.tracker.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@TestPropertySource(properties = {
    "app.rate-limit.enabled=true",
    "app.rate-limit.trust-proxy=true",
    "app.rate-limit.login.capacity=3",
    "app.rate-limit.login.period=PT1M",
    "app.rate-limit.api.capacity=5",
    "app.rate-limit.api.period=PT1M"
})
class RateLimitIntegrationTest extends AbstractPostgresIntegrationTest {

    private static final String ADMIN_USERNAME = "admin";
    private static final String ADMIN_PASSWORD = "TestAdminPass123!";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void loginAttemptsAreRateLimitedPerClientAddress() throws Exception {
        String wrongLogin = json(Map.of("username", ADMIN_USERNAME, "password", "wrong-password"));

        for (int attempt = 0; attempt < 3; attempt++) {
            mockMvc.perform(fromAddress(post("/api/auth/login"), "10.20.0.1")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(wrongLogin))
                    .andExpect(status().isUnauthorized());
        }

        MvcResult limited = mockMvc.perform(fromAddress(post("/api/auth/login"), "10.20.0.1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(wrongLogin))
                .andExpect(status().isTooManyRequests())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(header().exists(HttpHeaders.RETRY_AFTER))
                .andReturn();

        assertProblem(limited, "Too Many Requests", "Too many login attempts.");
        long retryAfter = Long.parseLong(limited.getResponse().getHeader(HttpHeaders.RETRY_AFTER));
        assertThat(retryAfter).isBetween(1L, 60L);

        // Another client address has its own bucket and can still sign in.
        mockMvc.perform(fromAddress(post("/api/auth/login"), "10.20.0.2")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of(
                                "username", ADMIN_USERNAME, "password", ADMIN_PASSWORD))))
                .andExpect(status().isOk());
    }

    @Test
    void authenticatedApiCallsAreRateLimitedPerUserAcrossAddresses() throws Exception {
        MvcResult login = mockMvc.perform(fromAddress(post("/api/auth/login"), "10.20.0.3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of(
                                "username", ADMIN_USERNAME, "password", ADMIN_PASSWORD))))
                .andExpect(status().isOk())
                .andReturn();
        String token = parse(login).get("token").asText();

        for (int request = 0; request < 5; request++) {
            mockMvc.perform(fromAddress(get("/api/equipment-types"), "10.20.0.3")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isOk());
        }

        MvcResult limited = mockMvc.perform(fromAddress(get("/api/equipment-types"), "10.20.0.3")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isTooManyRequests())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(header().exists(HttpHeaders.RETRY_AFTER))
                .andReturn();

        assertProblem(limited, "Too Many Requests", "Rate limit exceeded.");

        // The API bucket is keyed by username, so changing the client address does not bypass it.
        mockMvc.perform(fromAddress(get("/api/equipment-types"), "10.20.0.4")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void loginRateLimitUsesXRealIpWhenProxyIsTrusted() throws Exception {
        String wrongLogin = json(Map.of("username", ADMIN_USERNAME, "password", "wrong-password"));

        for (int attempt = 0; attempt < 3; attempt++) {
            mockMvc.perform(post("/api/auth/login")
                            .header("X-Real-IP", "203.0.113.10")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(wrongLogin))
                    .andExpect(status().isUnauthorized());
        }
        mockMvc.perform(post("/api/auth/login")
                        .header("X-Real-IP", "203.0.113.10")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(wrongLogin))
                .andExpect(status().isTooManyRequests());

        mockMvc.perform(post("/api/auth/login")
                        .header("X-Real-IP", "203.0.113.11")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(wrongLogin))
                .andExpect(status().isUnauthorized());
    }

    private MockHttpServletRequestBuilder fromAddress(
            MockHttpServletRequestBuilder request, String remoteAddress) {
        return request.with(servletRequest -> {
            servletRequest.setRemoteAddr(remoteAddress);
            return servletRequest;
        });
    }

    private void assertProblem(MvcResult result, String title, String detailPrefix)
            throws Exception {
        JsonNode problem = parse(result);
        assertThat(problem.get("type").asText())
                .isEqualTo("urn:eyerov:problem:rate-limit-exceeded");
        assertThat(problem.get("title").asText()).isEqualTo(title);
        assertThat(problem.get("status").asInt()).isEqualTo(429);
        assertThat(problem.get("detail").asText()).startsWith(detailPrefix);
        assertThat(problem.get("instance").asText()).isNotBlank();
    }

    private String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }

    private JsonNode parse(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsByteArray());
    }
}

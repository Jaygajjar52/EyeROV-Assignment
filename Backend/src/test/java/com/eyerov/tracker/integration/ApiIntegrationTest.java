package com.eyerov.tracker.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.eyerov.tracker.equipment.Equipment;
import com.eyerov.tracker.equipment.EquipmentRepository;
import com.eyerov.tracker.equipment.EquipmentStatus;
import com.eyerov.tracker.equipment.EquipmentType;
import com.eyerov.tracker.equipment.EquipmentTypeRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

class ApiIntegrationTest extends AbstractPostgresIntegrationTest {

    private static final String ADMIN_USERNAME = "admin";
    private static final String ADMIN_PASSWORD = "TestAdminPass123!";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private EquipmentRepository equipmentRepository;

    @Autowired
    private EquipmentTypeRepository equipmentTypeRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private JwtDecoder jwtDecoder;

    @Autowired
    private PlatformTransactionManager transactionManager;

    private String token;
    private Long rovTypeId;
    private Long cameraTypeId;

    @BeforeEach
    void cleanDataAndLogin() throws Exception {
        jdbcTemplate.update("DELETE FROM equipment_status_history");
        jdbcTemplate.update("DELETE FROM equipment");

        rovTypeId = equipmentTypeRepository.findByName("ROV").orElseThrow().getId();
        cameraTypeId = equipmentTypeRepository.findByName("Camera").orElseThrow().getId();

        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("username", ADMIN_USERNAME, "password", ADMIN_PASSWORD))))
                .andExpect(status().isOk())
                .andReturn();
        token = parse(loginResult).get("token").asText();
    }

    @Test
    void loginIssuesFifteenMinuteHs256JwtForSeededAdmin() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("username", " Admin ", "password", ADMIN_PASSWORD))))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.tokenType").value("Bearer"))
                .andExpect(jsonPath("$.user.username").value("admin"))
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andReturn();

        JsonNode body = parse(result);
        String jwtToken = body.get("token").asText();
        assertThat(jwtToken.split("\\.")).hasSize(3);

        Jwt jwt = jwtDecoder.decode(jwtToken);
        assertThat(jwt.getHeaders()).containsEntry("alg", "HS256");
        assertThat(jwt.getIssuer().toString()).isEqualTo("https://eyerov.local");
        assertThat(jwt.getSubject()).isEqualTo(body.at("/user/id").asText());
        assertThat(jwt.getClaimAsString("username")).isEqualTo(ADMIN_USERNAME);
        assertThat(Duration.between(jwt.getIssuedAt(), jwt.getExpiresAt()))
                .isEqualTo(Duration.ofMinutes(15));
        assertThat(Instant.parse(body.get("expiresAt").asText())).isEqualTo(jwt.getExpiresAt());
    }

    @Test
    void loginRejectsInvalidCredentialsWithProblemDetail() throws Exception {
        List<Map<String, String>> invalidCredentials = List.of(
                Map.of("username", ADMIN_USERNAME, "password", "WrongPassword123!"),
                Map.of("username", "ghost", "password", "WrongPassword123!"));

        for (Map<String, String> credentials : invalidCredentials) {
            MvcResult result = mockMvc.perform(post("/api/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(json(credentials)))
                    .andExpect(status().isUnauthorized())
                    .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                    .andReturn();

            JsonNode problem = parse(result);
            assertProblem(problem, 401, "urn:eyerov:problem:unauthorized", "/api/auth/login");
            assertThat(problem.get("detail").asText()).isEqualTo("Invalid username or password.");
            assertThat(problem.has("token")).isFalse();
        }
    }

    @Test
    void loginValidationErrorsUseProblemDetail() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andReturn();

        JsonNode problem = parse(result);
        assertProblem(problem, 400, "urn:eyerov:problem:validation", "/api/auth/login");
        assertThat(errorFields(problem)).containsExactlyInAnyOrder("username", "password");
    }

    @Test
    void protectedEndpointsRequireValidBearerToken() throws Exception {
        MvcResult missingToken = mockMvc.perform(get("/api/equipment"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, "Bearer"))
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andReturn();
        assertProblem(parse(missingToken), 401, "urn:eyerov:problem:unauthorized", "/api/equipment");

        MvcResult invalidToken = mockMvc.perform(get("/api/equipment")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer not-a-jwt"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andReturn();
        assertProblem(parse(invalidToken), 401, "urn:eyerov:problem:unauthorized", "/api/equipment");
    }

    @Test
    void corsAllowsConfiguredOriginAndRejectsUnknownOrigin() throws Exception {
        mockMvc.perform(options("/api/equipment")
                        .header(HttpHeaders.ORIGIN, "http://localhost:5173")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "authorization"))
                .andExpect(status().isOk())
                .andExpect(header().string(
                        HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:5173"))
                .andExpect(header().string(
                        HttpHeaders.ACCESS_CONTROL_ALLOW_METHODS, containsString("GET")));

        mockMvc.perform(options("/api/equipment")
                        .header(HttpHeaders.ORIGIN, "http://evil.example")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET"))
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN));
    }

    @Test
    void createsEquipmentRecordsInitialHistoryAndDefaultsStatus() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", "  Titan ROV  ");
        body.put("typeId", rovTypeId);

        MvcResult result = mockMvc.perform(post("/api/equipment")
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(body)))
                .andExpect(status().isCreated())
                .andExpect(header().string(
                        HttpHeaders.LOCATION, startsWith("/api/equipment/")))
                .andReturn();

        JsonNode created = parse(result);
        long id = created.get("id").asLong();
        assertThat(result.getResponse().getHeader(HttpHeaders.LOCATION))
                .isEqualTo("/api/equipment/" + id);
        assertThat(created.get("name").asText()).isEqualTo("Titan ROV");
        assertThat(created.get("typeId").asLong()).isEqualTo(rovTypeId);
        assertThat(created.get("typeName").asText()).isEqualTo("ROV");
        assertThat(created.get("status").asText()).isEqualTo("AVAILABLE");
        assertThat(created.get("version").asLong()).isZero();
        assertThat(created.hasNonNull("createdAt")).isTrue();
        assertThat(created.hasNonNull("updatedAt")).isTrue();

        JsonNode fetched = getJson("/api/equipment/" + id);
        assertThat(fetched.get("id").asLong()).isEqualTo(id);
        assertThat(fetched.get("name").asText()).isEqualTo("Titan ROV");

        JsonNode history = getJson("/api/equipment/" + id + "/history");
        assertThat(history.get("totalElements").asLong()).isEqualTo(1);
        assertThat(history.get("content")).hasSize(1);
        JsonNode initialEntry = history.get("content").get(0);
        assertThat(initialEntry.get("equipmentId").asLong()).isEqualTo(id);
        assertThat(initialEntry.get("previousStatus").isNull()).isTrue();
        assertThat(initialEntry.get("newStatus").asText()).isEqualTo("AVAILABLE");
        assertThat(initialEntry.get("changedBy").asText()).isEqualTo(ADMIN_USERNAME);
        assertThat(initialEntry.hasNonNull("changedAt")).isTrue();

        JsonNode types = parse(mockMvc.perform(get("/api/equipment-types")
                        .header(HttpHeaders.AUTHORIZATION, bearer()))
                .andExpect(status().isOk())
                .andReturn());
        List<String> typeNames = new ArrayList<>();
        types.forEach(type -> typeNames.add(type.get("name").asText()));
        assertThat(typeNames)
                .containsExactly("AUV", "Camera", "Manipulator", "ROV", "Sensor");
    }

    @Test
    void listsEquipmentWithFiltersSearchAndPagination() throws Exception {
        createEquipment("Titan ROV", rovTypeId, EquipmentStatus.AVAILABLE);
        createEquipment("Survey Camera", cameraTypeId, EquipmentStatus.IN_USE);
        createEquipment("Atlas ROV", rovTypeId, EquipmentStatus.IN_USE);

        JsonNode firstPage = getJson("/api/equipment", "page", "0", "size", "2");
        assertThat(firstPage.get("content")).hasSize(2);
        assertThat(firstPage.get("page").asInt()).isZero();
        assertThat(firstPage.get("size").asInt()).isEqualTo(2);
        assertThat(firstPage.get("totalElements").asLong()).isEqualTo(3);
        assertThat(firstPage.get("totalPages").asInt()).isEqualTo(2);
        assertThat(firstPage.get("first").asBoolean()).isTrue();
        assertThat(firstPage.get("last").asBoolean()).isFalse();

        JsonNode secondPage = getJson("/api/equipment", "page", "1", "size", "2");
        assertThat(secondPage.get("content")).hasSize(1);
        assertThat(secondPage.get("first").asBoolean()).isFalse();
        assertThat(secondPage.get("last").asBoolean()).isTrue();

        Set<String> allNames = new HashSet<>(equipmentNames(firstPage));
        allNames.addAll(equipmentNames(secondPage));
        assertThat(allNames).containsExactlyInAnyOrder("Titan ROV", "Survey Camera", "Atlas ROV");

        JsonNode inUse = getJson("/api/equipment", "status", "IN_USE");
        assertThat(equipmentNames(inUse)).containsExactlyInAnyOrder("Survey Camera", "Atlas ROV");

        JsonNode cameras = getJson("/api/equipment", "typeId", cameraTypeId.toString());
        assertThat(equipmentNames(cameras)).containsExactly("Survey Camera");

        JsonNode searchRov = getJson("/api/equipment", "q", "rov");
        assertThat(equipmentNames(searchRov)).containsExactlyInAnyOrder("Titan ROV", "Atlas ROV");

        JsonNode searchCaseInsensitive = getJson("/api/equipment", "q", "survey");
        assertThat(equipmentNames(searchCaseInsensitive)).containsExactly("Survey Camera");

        JsonNode literalWildcard = getJson("/api/equipment", "q", "%");
        assertThat(literalWildcard.get("totalElements").asLong()).isZero();

        JsonNode combined = getJson("/api/equipment", "status", "IN_USE", "q", "rov");
        assertThat(equipmentNames(combined)).containsExactly("Atlas ROV");
    }

    @Test
    void updatesMetadataAndRecordsOnlyRealStatusChanges() throws Exception {
        JsonNode created = createEquipment("Baseline ROV", rovTypeId, EquipmentStatus.AVAILABLE);
        long id = created.get("id").asLong();

        MvcResult metadataUpdate = mockMvc.perform(put("/api/equipment/{id}", id)
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(updateBody(
                                "Renamed ROV", cameraTypeId, EquipmentStatus.AVAILABLE, 0L))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.typeName").value("Camera"))
                .andExpect(jsonPath("$.status").value("AVAILABLE"))
                .andReturn();
        assertThat(parse(metadataUpdate).get("name").asText()).isEqualTo("Renamed ROV");
        assertThat(getJson("/api/equipment/" + id + "/history")
                .get("totalElements").asLong()).isEqualTo(1);

        mockMvc.perform(put("/api/equipment/{id}", id)
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(updateBody(
                                "Renamed ROV", cameraTypeId, EquipmentStatus.IN_USE, 1L))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(2))
                .andExpect(jsonPath("$.status").value("IN_USE"));

        JsonNode history = getJson("/api/equipment/" + id + "/history");
        assertThat(history.get("totalElements").asLong()).isEqualTo(2);
        JsonNode latest = history.get("content").get(0);
        assertThat(latest.get("previousStatus").asText()).isEqualTo("AVAILABLE");
        assertThat(latest.get("newStatus").asText()).isEqualTo("IN_USE");
        assertThat(latest.get("changedBy").asText()).isEqualTo(ADMIN_USERNAME);
        JsonNode initial = history.get("content").get(1);
        assertThat(initial.get("previousStatus").isNull()).isTrue();
        assertThat(initial.get("newStatus").asText()).isEqualTo("AVAILABLE");
    }

    @Test
    void staleVersionReturnsConflictAndPreservesEquipmentAndHistory() throws Exception {
        JsonNode created = createEquipment("Concurrency ROV", rovTypeId, EquipmentStatus.AVAILABLE);
        long id = created.get("id").asLong();

        mockMvc.perform(put("/api/equipment/{id}", id)
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(updateBody(
                                "First Update", rovTypeId, EquipmentStatus.AVAILABLE, 0L))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(1));

        MvcResult staleUpdate = mockMvc.perform(put("/api/equipment/{id}", id)
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(updateBody(
                                "Stale Update", rovTypeId, EquipmentStatus.IN_USE, 0L))))
                .andExpect(status().isConflict())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andReturn();
        JsonNode updateProblem = parse(staleUpdate);
        assertProblem(updateProblem, 409, "urn:eyerov:problem:conflict", "/api/equipment/" + id);
        assertThat(updateProblem.get("detail").asText()).contains("modified by another request");

        JsonNode current = getJson("/api/equipment/" + id);
        assertThat(current.get("name").asText()).isEqualTo("First Update");
        assertThat(current.get("status").asText()).isEqualTo("AVAILABLE");
        assertThat(current.get("version").asLong()).isEqualTo(1L);
        assertThat(getJson("/api/equipment/" + id + "/history")
                .get("totalElements").asLong()).isEqualTo(1);

        MvcResult staleDelete = mockMvc.perform(delete("/api/equipment/{id}", id)
                        .param("version", "0")
                        .header(HttpHeaders.AUTHORIZATION, bearer()))
                .andExpect(status().isConflict())
                .andReturn();
        assertProblem(parse(staleDelete), 409, "urn:eyerov:problem:conflict", "/api/equipment/" + id);
        assertThat(getJson("/api/equipment/" + id).get("id").asLong()).isEqualTo(id);
    }

    @Test
    void retiredIsFinalButMetadataRemainsEditable() throws Exception {
        JsonNode created = createEquipment("Retiring ROV", rovTypeId, EquipmentStatus.AVAILABLE);
        long id = created.get("id").asLong();

        mockMvc.perform(put("/api/equipment/{id}", id)
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(updateBody(
                                "Retiring ROV", rovTypeId, EquipmentStatus.RETIRED, 0L))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("RETIRED"))
                .andExpect(jsonPath("$.version").value(1));

        MvcResult reopenAttempt = mockMvc.perform(put("/api/equipment/{id}", id)
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(updateBody(
                                "Retiring ROV", rovTypeId, EquipmentStatus.AVAILABLE, 1L))))
                .andExpect(status().isConflict())
                .andReturn();
        JsonNode conflict = parse(reopenAttempt);
        assertProblem(conflict, 409, "urn:eyerov:problem:conflict", "/api/equipment/" + id);
        assertThat(conflict.get("detail").asText()).contains("RETIRED");

        JsonNode stillRetired = getJson("/api/equipment/" + id);
        assertThat(stillRetired.get("status").asText()).isEqualTo("RETIRED");
        assertThat(stillRetired.get("version").asLong()).isEqualTo(1L);
        assertThat(getJson("/api/equipment/" + id + "/history")
                .get("totalElements").asLong()).isEqualTo(2);

        mockMvc.perform(put("/api/equipment/{id}", id)
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(updateBody(
                                "Museum ROV", rovTypeId, EquipmentStatus.RETIRED, 1L))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Museum ROV"))
                .andExpect(jsonPath("$.version").value(2));

        mockMvc.perform(put("/api/equipment/{id}", id)
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(updateBody(
                                "Museum ROV", rovTypeId, EquipmentStatus.MAINTENANCE, 2L))))
                .andExpect(status().isConflict());
        assertThat(getJson("/api/equipment/" + id + "/history")
                .get("totalElements").asLong()).isEqualTo(2);
    }

    @Test
    void softDeletesEquipmentAndPreservesHistoryInDatabase() throws Exception {
        JsonNode created = createEquipment("Deletable ROV", rovTypeId, EquipmentStatus.AVAILABLE);
        long id = created.get("id").asLong();

        mockMvc.perform(put("/api/equipment/{id}", id)
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(updateBody(
                                "Deletable ROV", rovTypeId, EquipmentStatus.IN_USE, 0L))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(1));

        MvcResult deleted = mockMvc.perform(delete("/api/equipment/{id}", id)
                        .param("version", "1")
                        .header(HttpHeaders.AUTHORIZATION, bearer()))
                .andExpect(status().isNoContent())
                .andReturn();
        assertThat(deleted.getResponse().getContentAsString()).isEmpty();

        MvcResult missing = mockMvc.perform(get("/api/equipment/{id}", id)
                        .header(HttpHeaders.AUTHORIZATION, bearer()))
                .andExpect(status().isNotFound())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andReturn();
        assertProblem(parse(missing), 404, "urn:eyerov:problem:not-found", "/api/equipment/" + id);

        mockMvc.perform(get("/api/equipment/{id}/history", id)
                        .header(HttpHeaders.AUTHORIZATION, bearer()))
                .andExpect(status().isNotFound());
        assertThat(getJson("/api/equipment").get("totalElements").asLong()).isZero();

        mockMvc.perform(delete("/api/equipment/{id}", id)
                        .param("version", "2")
                        .header(HttpHeaders.AUTHORIZATION, bearer()))
                .andExpect(status().isNotFound());

        Map<String, Object> row = jdbcTemplate.queryForMap(
                "SELECT version, deleted_at FROM equipment WHERE id = ?", id);
        assertThat(((Number) row.get("version")).longValue()).isEqualTo(2L);
        assertThat(row.get("deleted_at")).isNotNull();
        Integer historyRows = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM equipment_status_history WHERE equipment_id = ?",
                Integer.class,
                id);
        assertThat(historyRows).isEqualTo(2);
    }

    @Test
    void validationAndMissingResourcesReturnProblemDetails() throws Exception {
        Map<String, Object> blank = new LinkedHashMap<>();
        blank.put("name", "   ");
        blank.put("typeId", null);
        MvcResult blankResult = mockMvc.perform(post("/api/equipment")
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(blank)))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andReturn();
        JsonNode blankProblem = parse(blankResult);
        assertProblem(blankProblem, 400, "urn:eyerov:problem:validation", "/api/equipment");
        assertThat(errorFields(blankProblem)).containsExactlyInAnyOrder("name", "typeId");

        MvcResult unknownType = mockMvc.perform(post("/api/equipment")
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("name", "Unknown Type ROV", "typeId", 999999L))))
                .andExpect(status().isNotFound())
                .andReturn();
        JsonNode unknownTypeProblem = parse(unknownType);
        assertProblem(unknownTypeProblem, 404, "urn:eyerov:problem:not-found", "/api/equipment");
        assertThat(unknownTypeProblem.get("detail").asText())
                .isEqualTo("Equipment type 999999 was not found.");

        MvcResult invalidEnum = mockMvc.perform(post("/api/equipment")
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of(
                                "name", "Bad Status ROV", "typeId", rovTypeId, "status", "BROKEN"))))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andReturn();
        assertProblem(parse(invalidEnum), 400, "urn:eyerov:problem:bad-request", "/api/equipment");

        MvcResult badStatusFilter = mockMvc.perform(get("/api/equipment")
                        .param("status", "BROKEN")
                        .header(HttpHeaders.AUTHORIZATION, bearer()))
                .andExpect(status().isBadRequest())
                .andReturn();
        assertProblem(parse(badStatusFilter), 400, "urn:eyerov:problem:bad-request", "/api/equipment");

        MvcResult badPage = mockMvc.perform(get("/api/equipment")
                        .param("page", "-1")
                        .header(HttpHeaders.AUTHORIZATION, bearer()))
                .andExpect(status().isBadRequest())
                .andReturn();
        assertProblem(parse(badPage), 400, "urn:eyerov:problem:bad-request", "/api/equipment");

        MvcResult badSize = mockMvc.perform(get("/api/equipment")
                        .param("size", "101")
                        .header(HttpHeaders.AUTHORIZATION, bearer()))
                .andExpect(status().isBadRequest())
                .andReturn();
        assertProblem(parse(badSize), 400, "urn:eyerov:problem:bad-request", "/api/equipment");

        MvcResult missingEquipment = mockMvc.perform(get("/api/equipment/999999")
                        .header(HttpHeaders.AUTHORIZATION, bearer()))
                .andExpect(status().isNotFound())
                .andReturn();
        assertProblem(parse(missingEquipment), 404, "urn:eyerov:problem:not-found",
                "/api/equipment/999999");

        JsonNode created = createEquipment("Delete Needs Version", rovTypeId, EquipmentStatus.AVAILABLE);
        long id = created.get("id").asLong();

        MvcResult missingVersion = mockMvc.perform(delete("/api/equipment/{id}", id)
                        .header(HttpHeaders.AUTHORIZATION, bearer()))
                .andExpect(status().isBadRequest())
                .andReturn();
        JsonNode missingVersionProblem = parse(missingVersion);
        assertProblem(missingVersionProblem, 400, "urn:eyerov:problem:bad-request",
                "/api/equipment/" + id);
        assertThat(missingVersionProblem.get("detail").asText())
                .isEqualTo("Required parameter 'version' is missing.");

        Map<String, Object> updateWithoutVersion = new LinkedHashMap<>();
        updateWithoutVersion.put("name", "Still Invalid");
        updateWithoutVersion.put("typeId", rovTypeId);
        updateWithoutVersion.put("status", "AVAILABLE");
        MvcResult missingUpdateVersion = mockMvc.perform(put("/api/equipment/{id}", id)
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(updateWithoutVersion)))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andReturn();
        JsonNode updateProblem = parse(missingUpdateVersion);
        assertProblem(updateProblem, 400, "urn:eyerov:problem:validation", "/api/equipment/" + id);
        assertThat(errorFields(updateProblem)).contains("version");
    }

    @Test
    void frameworkErrorsUseProblemDetail() throws Exception {
        MvcResult unsupportedMediaType = mockMvc.perform(post("/api/equipment")
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.TEXT_PLAIN)
                        .content("plain text body"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andReturn();
        assertProblem(parse(unsupportedMediaType), 415,
                "urn:eyerov:problem:unsupported-media-type", "/api/equipment");

        MvcResult methodNotAllowed = mockMvc.perform(patch("/api/equipment")
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andReturn();
        assertProblem(parse(methodNotAllowed), 405,
                "urn:eyerov:problem:method-not-allowed", "/api/equipment");
    }

    @Test
    void optimisticVersionRejectsConcurrentWriters() throws Exception {
        EquipmentType rov = equipmentTypeRepository.findById(rovTypeId).orElseThrow();
        Equipment seed = equipmentRepository.saveAndFlush(
                new Equipment("Concurrent ROV", rov, EquipmentStatus.AVAILABLE));
        long id = seed.getId();

        TransactionTemplate transactionTemplate = new TransactionTemplate(transactionManager);
        CountDownLatch bothLoaded = new CountDownLatch(2);
        CountDownLatch firstCommitted = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);

        try {
            Future<Long> firstWriter = executor.submit(() -> {
                try {
                    return transactionTemplate.execute(status -> {
                        Equipment equipment = equipmentRepository.findById(id).orElseThrow();
                        bothLoaded.countDown();
                        await(bothLoaded);
                        equipment.updateDetails(
                                "First Writer", equipment.getType(), equipment.getStatus());
                        equipmentRepository.flush();
                        return equipment.getVersion();
                    });
                } finally {
                    firstCommitted.countDown();
                }
            });

            Future<Throwable> secondWriter = executor.submit(() -> {
                try {
                    transactionTemplate.executeWithoutResult(status -> {
                        Equipment equipment = equipmentRepository.findById(id).orElseThrow();
                        bothLoaded.countDown();
                        await(bothLoaded);
                        await(firstCommitted);
                        equipment.updateDetails(
                                "Second Writer", equipment.getType(), equipment.getStatus());
                        equipmentRepository.flush();
                    });
                    return null;
                } catch (Throwable failure) {
                    return failure;
                }
            });

            assertThat(firstWriter.get(15, TimeUnit.SECONDS)).isEqualTo(1L);
            Throwable failure = secondWriter.get(15, TimeUnit.SECONDS);
            assertThat(failure).isInstanceOf(OptimisticLockingFailureException.class);
        } finally {
            executor.shutdownNow();
            executor.awaitTermination(5, TimeUnit.SECONDS);
        }

        Map<String, Object> row = jdbcTemplate.queryForMap(
                "SELECT name, version FROM equipment WHERE id = ?", id);
        assertThat(row.get("name")).isEqualTo("First Writer");
        assertThat(((Number) row.get("version")).longValue()).isEqualTo(1L);
    }

    private JsonNode createEquipment(String name, long typeId, EquipmentStatus status)
            throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("typeId", typeId);
        if (status != null) {
            body.put("status", status.name());
        }

        MvcResult result = mockMvc.perform(post("/api/equipment")
                        .header(HttpHeaders.AUTHORIZATION, bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(body)))
                .andExpect(status().isCreated())
                .andExpect(header().string(
                        HttpHeaders.LOCATION, startsWith("/api/equipment/")))
                .andReturn();
        return parse(result);
    }

    private JsonNode getJson(String path, String... queryPairs) throws Exception {
        MockHttpServletRequestBuilder request = get(path)
                .header(HttpHeaders.AUTHORIZATION, bearer());
        for (int index = 0; index < queryPairs.length; index += 2) {
            request.param(queryPairs[index], queryPairs[index + 1]);
        }
        MvcResult result = mockMvc.perform(request)
                .andExpect(status().isOk())
                .andReturn();
        return parse(result);
    }

    private Map<String, Object> updateBody(
            String name, long typeId, EquipmentStatus status, long version) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("typeId", typeId);
        body.put("status", status.name());
        body.put("version", version);
        return body;
    }

    private JsonNode parse(MvcResult result) throws Exception {
        return objectMapper.readTree(
                result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }

    private String bearer() {
        return "Bearer " + token;
    }

    private List<String> equipmentNames(JsonNode page) {
        List<String> names = new ArrayList<>();
        page.get("content").forEach(item -> names.add(item.get("name").asText()));
        return names;
    }

    private Set<String> errorFields(JsonNode problem) {
        Set<String> fields = new HashSet<>();
        problem.get("errors").forEach(error -> fields.add(error.get("field").asText()));
        return fields;
    }

    private void assertProblem(JsonNode problem, int status, String type, String instance) {
        assertThat(problem.get("status").asInt()).isEqualTo(status);
        assertThat(problem.get("type").asText()).isEqualTo(type);
        assertThat(problem.get("title").asText()).isNotBlank();
        assertThat(problem.get("detail").asText()).isNotBlank();
        assertThat(problem.get("instance").asText()).isEqualTo(instance);
    }

    private static void await(CountDownLatch latch) {
        try {
            if (!latch.await(10, TimeUnit.SECONDS)) {
                throw new IllegalStateException("Timed out waiting for concurrent test latch.");
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted while waiting for concurrent test.", exception);
        }
    }
}

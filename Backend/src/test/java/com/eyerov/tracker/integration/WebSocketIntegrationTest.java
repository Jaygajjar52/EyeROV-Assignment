package com.eyerov.tracker.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.eyerov.tracker.equipment.EquipmentTypeRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.lang.reflect.Type;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageHeaders;
import org.springframework.messaging.converter.MessageConverter;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.util.MimeTypeUtils;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompFrameHandler;
import org.springframework.messaging.simp.stomp.StompHeaders;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.messaging.simp.stomp.StompSessionHandlerAdapter;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;
import org.testcontainers.containers.PostgreSQLContainer;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class WebSocketIntegrationTest {

    private static final String TOPIC = "/topic/equipment";
    private static final String ADMIN_USERNAME = "admin";
    private static final String ADMIN_PASSWORD = "TestAdminPass123!";

    @DynamicPropertySource
    static void datasourceProperties(DynamicPropertyRegistry registry) {
        PostgreSQLContainer<?> postgres = AbstractPostgresIntegrationTest.POSTGRES;
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private EquipmentTypeRepository equipmentTypeRepository;

    @Autowired
    private JwtEncoder jwtEncoder;

    private final List<WebSocketStompClient> stompClients = new ArrayList<>();
    private final List<StompSession> sessions = new ArrayList<>();
    private String token;
    private Long rovTypeId;

    @BeforeEach
    void setUp() {
        jdbcTemplate.update("DELETE FROM equipment_status_history");
        jdbcTemplate.update("DELETE FROM equipment");
        rovTypeId = equipmentTypeRepository.findByName("ROV").orElseThrow().getId();
        token = login();
    }

    @AfterEach
    void tearDown() {
        sessions.forEach(session -> {
            if (session.isConnected()) {
                session.disconnect();
            }
        });
        sessions.clear();
        stompClients.forEach(WebSocketStompClient::stop);
        stompClients.clear();
        jdbcTemplate.update("DELETE FROM equipment_status_history");
        jdbcTemplate.update("DELETE FROM equipment");
    }

    @Test
    void broadcastsCommittedMutationsToAuthenticatedSubscribers() throws Exception {
        ConnectedClient client = openSubscription(token);
        awaitSubscription(client);

        ResponseEntity<JsonNode> createdResponse =
                createEquipment(token, "Live ROV", rovTypeId, "AVAILABLE");
        assertThat(createdResponse.getStatusCode().value()).isEqualTo(201);
        JsonNode created = createdResponse.getBody();
        long equipmentId = created.get("id").asLong();
        long createdVersion = created.get("version").asLong();

        JsonNode createdEvent = awaitEvent(client.frameHandler());
        assertThat(createdEvent.get("type").asText()).isEqualTo("CREATED");
        assertThat(createdEvent.get("eventId").asText()).isNotBlank();
        assertThat(createdEvent.get("equipmentId").asLong()).isEqualTo(equipmentId);
        assertThat(createdEvent.get("name").asText()).isEqualTo("Live ROV");
        assertThat(createdEvent.get("typeId").asLong()).isEqualTo(rovTypeId);
        assertThat(createdEvent.get("status").asText()).isEqualTo("AVAILABLE");
        assertThat(createdEvent.get("version").asLong()).isEqualTo(createdVersion);
        assertThat(createdEvent.get("actor").asText()).isEqualTo(ADMIN_USERNAME);
        assertThat(Instant.parse(createdEvent.get("occurredAt").asText())).isNotNull();

        // A rejected optimistic update must not broadcast anything.
        ResponseEntity<JsonNode> staleUpdate = updateEquipment(
                token, equipmentId, createdVersion + 99, "Stale Name", rovTypeId, "IN_USE");
        assertThat(staleUpdate.getStatusCode().value()).isEqualTo(409);
        assertThat(pollEvent(client.frameHandler(), 500, TimeUnit.MILLISECONDS)).isNull();

        ResponseEntity<JsonNode> updatedResponse = updateEquipment(
                token, equipmentId, createdVersion, "Live ROV Mk II", rovTypeId, "IN_USE");
        assertThat(updatedResponse.getStatusCode().value()).isEqualTo(200);
        JsonNode updated = updatedResponse.getBody();
        long updatedVersion = updated.get("version").asLong();
        assertThat(updatedVersion).isGreaterThan(createdVersion);

        JsonNode updatedEvent = awaitEvent(client.frameHandler());
        assertThat(updatedEvent.get("type").asText()).isEqualTo("UPDATED");
        assertThat(updatedEvent.get("equipmentId").asLong()).isEqualTo(equipmentId);
        assertThat(updatedEvent.get("name").asText()).isEqualTo("Live ROV Mk II");
        assertThat(updatedEvent.get("status").asText()).isEqualTo("IN_USE");
        assertThat(updatedEvent.get("version").asLong()).isEqualTo(updatedVersion);
        assertThat(updatedEvent.get("actor").asText()).isEqualTo(ADMIN_USERNAME);
        assertThat(updatedEvent.get("eventId").asText())
                .isNotEqualTo(createdEvent.get("eventId").asText());

        ResponseEntity<Void> deleteResponse = deleteEquipment(token, equipmentId, updatedVersion);
        assertThat(deleteResponse.getStatusCode().value()).isEqualTo(204);

        JsonNode deletedEvent = awaitEvent(client.frameHandler());
        assertThat(deletedEvent.get("type").asText()).isEqualTo("DELETED");
        assertThat(deletedEvent.get("equipmentId").asLong()).isEqualTo(equipmentId);
        assertThat(deletedEvent.get("name").asText()).isEqualTo("Live ROV Mk II");
        assertThat(deletedEvent.get("actor").asText()).isEqualTo(ADMIN_USERNAME);
    }

    @Test
    void rejectsConnectWithoutValidJwt() {
        assertThatThrownBy(() -> connect(null)).isInstanceOf(Exception.class);
        assertThatThrownBy(() -> connect("not-a-valid-jwt")).isInstanceOf(Exception.class);
        assertThatThrownBy(() -> connect(expiredToken())).isInstanceOf(Exception.class);
    }

    @Test
    void rejectsClientSendAndDisallowedSubscriptions() throws Exception {
        ConnectedClient sender = connect(token);
        sender.session().send(TOPIC, "{\"type\":\"DELETED\",\"equipmentId\":999}");
        awaitRejected(sender);

        ConnectedClient subscriber = connect(token);
        subscriber.session().subscribe("/topic/other", new QueueingFrameHandler());
        awaitRejected(subscriber);
    }

    private ConnectedClient openSubscription(String jwt) throws Exception {
        ConnectedClient client = connect(jwt);
        client.session().subscribe(TOPIC, client.frameHandler());
        return client;
    }

    private ConnectedClient connect(String jwt) throws Exception {
        WebSocketStompClient stompClient = new WebSocketStompClient(new StandardWebSocketClient());
        stompClient.setMessageConverter(new Utf8PayloadConverter());
        stompClient.setDefaultHeartbeat(new long[] {0, 0});
        RecordingSessionHandler sessionHandler = new RecordingSessionHandler();
        StompHeaders connectHeaders = new StompHeaders();
        connectHeaders.setHost("localhost");
        if (jwt != null) {
            connectHeaders.add(HttpHeaders.AUTHORIZATION, "Bearer " + jwt);
        }
        try {
            StompSession session = stompClient
                    .connectAsync(
                            "ws://localhost:" + port + "/ws",
                            new WebSocketHttpHeaders(),
                            connectHeaders,
                            sessionHandler)
                    .get(5, TimeUnit.SECONDS);
            stompClients.add(stompClient);
            sessions.add(session);
            return new ConnectedClient(session, sessionHandler, new QueueingFrameHandler());
        } catch (Exception exception) {
            stompClient.stop();
            throw exception;
        }
    }

    private void awaitSubscription(ConnectedClient client) throws Exception {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        int attempt = 0;
        while (System.nanoTime() < deadline) {
            attempt++;
            // The simple broker does not acknowledge SUBSCRIBE frames, so a throwaway create
            // confirms the subscription is active before the assertions begin.
            ResponseEntity<JsonNode> created =
                    createEquipment(token, warmupName(attempt), rovTypeId, "AVAILABLE");
            assertThat(created.getStatusCode().value()).isEqualTo(201);
            long warmupId = created.getBody().get("id").asLong();
            long pollDeadline = Math.min(
                    deadline, System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(500));
            while (System.nanoTime() < pollDeadline) {
                String payload = client.frameHandler().events.poll(100, TimeUnit.MILLISECONDS);
                if (payload != null
                        && objectMapper.readTree(payload).get("equipmentId").asLong() == warmupId) {
                    return;
                }
            }
        }
        throw new AssertionError("STOMP subscription did not receive events within 5 seconds.");
    }

    private static String warmupName(int attempt) {
        return "Subscription warm-up " + attempt;
    }

    private JsonNode pollEvent(QueueingFrameHandler handler, long timeout, TimeUnit unit)
            throws Exception {
        long deadline = System.nanoTime() + unit.toNanos(timeout);
        while (true) {
            long remaining = deadline - System.nanoTime();
            if (remaining <= 0) {
                return null;
            }
            String payload = handler.events.poll(remaining, TimeUnit.NANOSECONDS);
            if (payload == null) {
                return null;
            }
            JsonNode event = objectMapper.readTree(payload);
            if (!event.path("name").asText().startsWith("Subscription warm-up ")) {
                return event;
            }
        }
    }

    private void awaitRejected(ConnectedClient client) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (System.nanoTime() < deadline) {
            if (client.sessionHandler().failure.isDone() || !client.session().isConnected()) {
                return;
            }
            Thread.sleep(25);
        }
        throw new AssertionError("Expected the STOMP frame to be rejected.");
    }

    private JsonNode awaitEvent(QueueingFrameHandler handler) throws Exception {
        JsonNode event = pollEvent(handler, 5, TimeUnit.SECONDS);
        assertThat(event).as("equipment event payload").isNotNull();
        return event;
    }

    private String login() {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        ResponseEntity<JsonNode> response = restTemplate.postForEntity(
                "/api/auth/login",
                new HttpEntity<>(
                        Map.of("username", ADMIN_USERNAME, "password", ADMIN_PASSWORD), headers),
                JsonNode.class);
        assertThat(response.getStatusCode().value()).isEqualTo(200);
        return response.getBody().get("token").asText();
    }

    private String expiredToken() {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer("https://eyerov.local")
                .subject("1")
                .claim("username", ADMIN_USERNAME)
                .issuedAt(now.minusSeconds(120))
                .expiresAt(now.minusSeconds(60))
                .build();
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        return jwtEncoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
    }

    private ResponseEntity<JsonNode> createEquipment(
            String jwt, String name, Long typeId, String status) {
        HttpHeaders headers = authorizedJsonHeaders(jwt);
        return restTemplate.postForEntity(
                "/api/equipment",
                new HttpEntity<>(
                        Map.of("name", name, "typeId", typeId, "status", status), headers),
                JsonNode.class);
    }

    private ResponseEntity<JsonNode> updateEquipment(
            String jwt, long id, long version, String name, Long typeId, String status) {
        HttpHeaders headers = authorizedJsonHeaders(jwt);
        return restTemplate.exchange(
                "/api/equipment/" + id,
                HttpMethod.PUT,
                new HttpEntity<>(
                        Map.of(
                                "name", name,
                                "typeId", typeId,
                                "status", status,
                                "version", version),
                        headers),
                JsonNode.class);
    }

    private ResponseEntity<Void> deleteEquipment(String jwt, long id, long version) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(jwt);
        return restTemplate.exchange(
                "/api/equipment/" + id + "?version=" + version,
                HttpMethod.DELETE,
                new HttpEntity<>(headers),
                Void.class);
    }

    private HttpHeaders authorizedJsonHeaders(String jwt) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(jwt);
        headers.setContentType(MediaType.APPLICATION_JSON);
        return headers;
    }

    private record ConnectedClient(
            StompSession session,
            RecordingSessionHandler sessionHandler,
            QueueingFrameHandler frameHandler) {
    }

    /** Reads the JSON text frame regardless of the server's application/json content type. */
    private static final class Utf8PayloadConverter implements MessageConverter {

        @Override
        public Object fromMessage(Message<?> message, Class<?> targetClass) {
            Object payload = message.getPayload();
            if (payload instanceof byte[] bytes) {
                return new String(bytes, StandardCharsets.UTF_8);
            }
            return payload instanceof String text ? text : null;
        }

        @Override
        public Message<?> toMessage(Object payload, MessageHeaders headers) {
            if (!(payload instanceof String text)) {
                return null;
            }
            byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
            MessageHeaderAccessor accessor =
                    MessageHeaderAccessor.getAccessor(headers, MessageHeaderAccessor.class);
            if (accessor != null && accessor.isMutable()) {
                accessor.setHeaderIfAbsent(MessageHeaders.CONTENT_TYPE, MimeTypeUtils.TEXT_PLAIN);
                return MessageBuilder.createMessage(bytes, accessor.getMessageHeaders());
            }
            MessageBuilder<byte[]> builder = MessageBuilder.withPayload(bytes).copyHeaders(headers);
            builder.setHeaderIfAbsent(MessageHeaders.CONTENT_TYPE, MimeTypeUtils.TEXT_PLAIN);
            return builder.build();
        }
    }

    private static final class QueueingFrameHandler implements StompFrameHandler {

        private final BlockingQueue<String> events = new LinkedBlockingQueue<>();

        @Override
        public Type getPayloadType(StompHeaders headers) {
            return String.class;
        }

        @Override
        public void handleFrame(StompHeaders headers, Object payload) {
            if (payload instanceof String text) {
                events.add(text);
            }
        }
    }

    private static final class RecordingSessionHandler extends StompSessionHandlerAdapter {

        private final CompletableFuture<Throwable> failure = new CompletableFuture<>();

        @Override
        public void handleException(
                StompSession session,
                StompCommand command,
                StompHeaders headers,
                byte[] payload,
                Throwable exception) {
            failure.complete(exception);
        }

        @Override
        public void handleTransportError(StompSession session, Throwable exception) {
            failure.complete(exception);
        }
    }
}

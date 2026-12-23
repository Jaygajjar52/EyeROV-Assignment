package com.eyerov.tracker.live;

import java.security.Principal;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpHeaders;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

/**
 * Authenticates STOMP CONNECT frames with the same JWT access token used by the REST API and
 * restricts authenticated sessions to read-only subscriptions on the equipment topic. The token
 * travels in the CONNECT {@code Authorization} header because browsers cannot set HTTP headers on
 * a WebSocket handshake.
 */
@Component
public class StompAuthInterceptor implements ChannelInterceptor {

    private final JwtDecoder jwtDecoder;
    private final Map<String, JwtAuthenticationToken> sessionAuthentications =
            new ConcurrentHashMap<>();

    public StompAuthInterceptor(JwtDecoder jwtDecoder) {
        this.jwtDecoder = jwtDecoder;
    }

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor accessor =
                MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (accessor == null || accessor.getCommand() == null) {
            return message;
        }
        StompCommand command = accessor.getCommand();
        if (command == StompCommand.DISCONNECT) {
            // Closing a connection never needs authentication and must not fail with an ERROR frame.
            return message;
        }
        if (command == StompCommand.CONNECT || command == StompCommand.STOMP) {
            JwtAuthenticationToken authentication = authenticate(accessor);
            accessor.setUser(authentication);
            String sessionId = accessor.getSessionId();
            if (sessionId != null) {
                sessionAuthentications.put(sessionId, authentication);
            }
            return message;
        }

        JwtAuthenticationToken authentication = resolveAuthentication(accessor);
        if (authentication == null) {
            throw new AccessDeniedException("Authentication is required for this STOMP frame.");
        }
        if (command == StompCommand.SUBSCRIBE) {
            if (!WebSocketConfig.EQUIPMENT_TOPIC.equals(accessor.getDestination())) {
                throw new AccessDeniedException("Subscription destination is not allowed.");
            }
        } else if (command == StompCommand.UNSUBSCRIBE) {
            // Allowed for authenticated sessions.
        } else {
            throw new AccessDeniedException(
                    "STOMP command " + command + " is not allowed from clients.");
        }
        accessor.setUser(authentication);
        return message;
    }

    @EventListener
    public void onSessionDisconnect(SessionDisconnectEvent event) {
        sessionAuthentications.remove(event.getSessionId());
    }

    private JwtAuthenticationToken authenticate(StompHeaderAccessor accessor) {
        String authorization = accessor.getFirstNativeHeader(HttpHeaders.AUTHORIZATION);
        if (authorization == null) {
            throw new BadCredentialsException("Missing STOMP Authorization header.");
        }
        String prefix = "Bearer ";
        if (authorization.length() <= prefix.length()
                || !authorization.regionMatches(true, 0, prefix, 0, prefix.length())) {
            throw new BadCredentialsException("STOMP Authorization header must use Bearer.");
        }
        String token = authorization.substring(prefix.length()).trim();
        if (token.isEmpty()) {
            throw new BadCredentialsException("Missing STOMP access token.");
        }
        Jwt jwt;
        try {
            jwt = jwtDecoder.decode(token);
        } catch (JwtException exception) {
            throw new BadCredentialsException("Invalid or expired access token.");
        }
        String subject = jwt.getSubject();
        if (subject == null || !subject.chars().allMatch(Character::isDigit)) {
            throw new BadCredentialsException("Invalid access token subject.");
        }
        String username = jwt.getClaimAsString("username");
        if (username == null || username.isBlank()) {
            throw new BadCredentialsException("Invalid access token.");
        }
        return new JwtAuthenticationToken(jwt, List.of(), username);
    }

    private JwtAuthenticationToken resolveAuthentication(StompHeaderAccessor accessor) {
        Principal user = accessor.getUser();
        if (user instanceof JwtAuthenticationToken token) {
            return token;
        }
        String sessionId = accessor.getSessionId();
        return sessionId == null ? null : sessionAuthentications.get(sessionId);
    }
}

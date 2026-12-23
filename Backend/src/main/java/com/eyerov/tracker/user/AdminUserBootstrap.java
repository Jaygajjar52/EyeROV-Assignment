package com.eyerov.tracker.user;

import java.nio.charset.StandardCharsets;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
public class AdminUserBootstrap implements ApplicationRunner {

    private static final Logger LOGGER = LoggerFactory.getLogger(AdminUserBootstrap.class);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final String username;
    private final String password;

    public AdminUserBootstrap(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            @Value("${app.bootstrap-admin.username:}") String rawUsername,
            @Value("${app.bootstrap-admin.password:}") String rawPassword) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;

        String normalizedUsername = Usernames.normalize(rawUsername);
        if (!Usernames.isValid(normalizedUsername)) {
            throw new IllegalStateException(
                    "APP_ADMIN_USERNAME must be 3-50 characters using lowercase letters, digits, '.', '_' or '-'.");
        }
        if (rawPassword == null
                || rawPassword.length() < 8
                || rawPassword.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new IllegalStateException(
                    "APP_ADMIN_PASSWORD must be at least 8 characters and at most 72 UTF-8 bytes.");
        }

        this.username = normalizedUsername;
        this.password = rawPassword;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (userRepository.existsByUsername(username)) {
            LOGGER.info("Bootstrap user '{}' already exists; leaving it unchanged.", username);
            return;
        }

        userRepository.save(new User(username, passwordEncoder.encode(password)));
        LOGGER.info("Created bootstrap user '{}' from environment configuration.", username);
    }
}

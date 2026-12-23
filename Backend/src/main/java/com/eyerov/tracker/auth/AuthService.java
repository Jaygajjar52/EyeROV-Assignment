package com.eyerov.tracker.auth;

import com.eyerov.tracker.auth.dto.LoginRequest;
import com.eyerov.tracker.auth.dto.LoginResponse;
import com.eyerov.tracker.auth.dto.UserResponse;
import com.eyerov.tracker.user.User;
import com.eyerov.tracker.user.UserRepository;
import com.eyerov.tracker.user.Usernames;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private static final int BCRYPT_MAX_PASSWORD_BYTES = 72;

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenService jwtTokenService;
    private final String dummyPasswordHash;

    public AuthService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JwtTokenService jwtTokenService) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtTokenService = jwtTokenService;
        this.dummyPasswordHash = passwordEncoder.encode("timing-equalization-dummy-password");
    }

    @Transactional(readOnly = true)
    public LoginResponse login(LoginRequest request) {
        String username = Usernames.normalize(request.username());
        String password = request.password();

        if (password.getBytes(StandardCharsets.UTF_8).length > BCRYPT_MAX_PASSWORD_BYTES) {
            throw new BadCredentialsException("Invalid username or password.");
        }

        Optional<User> user = userRepository.findByUsername(username);
        if (user.isEmpty()) {
            passwordEncoder.matches(password, dummyPasswordHash);
            throw new BadCredentialsException("Invalid username or password.");
        }

        User authenticatedUser = user.get();
        if (!passwordEncoder.matches(password, authenticatedUser.getPasswordHash())) {
            throw new BadCredentialsException("Invalid username or password.");
        }

        IssuedToken issuedToken = jwtTokenService.issue(authenticatedUser);
        return new LoginResponse(
                issuedToken.value(),
                "Bearer",
                issuedToken.expiresAt(),
                new UserResponse(authenticatedUser.getId(), authenticatedUser.getUsername()));
    }
}

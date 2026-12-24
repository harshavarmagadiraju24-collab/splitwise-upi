package com.splitwise.backend.service;

import com.splitwise.backend.dto.AuthResponse;
import com.splitwise.backend.dto.LoginRequest;
import com.splitwise.backend.dto.RegisterRequest;
import com.splitwise.backend.dto.UserResponse;
import com.splitwise.backend.entity.User;
import com.splitwise.backend.repository.UserRepository;
import com.splitwise.backend.security.JwtService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    @Transactional
    public AuthResponse register(RegisterRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase();

        if (userRepository.existsByEmail(normalizedEmail)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Email is already registered");
        }

        User user = User.builder()
                .name(request.name().trim())
                .email(normalizedEmail)
                .passwordHash(passwordEncoder.encode(request.password()))
                .upiId(request.upiId() != null ? request.upiId().trim() : null)
                .build();

        User saved = userRepository.save(user);
        String token = jwtService.generateToken(saved);
        return new AuthResponse(token, "Bearer", UserResponse.from(saved));
    }

    @Transactional
    public AuthResponse login(LoginRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase();

        User user = userRepository.findByEmail(normalizedEmail)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password"));

        boolean passwordMatches;
        if (user.getPasswordHash().startsWith("$2")) {
            passwordMatches = passwordEncoder.matches(request.password(), user.getPasswordHash());
        } else {
            // One-time upgrade for pre-BCrypt test users already in MySQL
            passwordMatches = user.getPasswordHash().equals(request.password());
            if (passwordMatches) {
                user.setPasswordHash(passwordEncoder.encode(request.password()));
                userRepository.save(user);
            }
        }

        if (!passwordMatches) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password");
        }

        String token = jwtService.generateToken(user);
        return new AuthResponse(token, "Bearer", UserResponse.from(user));
    }

    @Transactional(readOnly = true)
    public UserResponse getCurrentUser(String email) {
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        return UserResponse.from(user);
    }
}
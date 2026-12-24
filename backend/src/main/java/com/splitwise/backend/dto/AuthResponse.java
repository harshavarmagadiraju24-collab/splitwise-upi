package com.splitwise.backend.dto;

public record AuthResponse(
    String token,
    String tokenType,
    UserResponse user
) {}
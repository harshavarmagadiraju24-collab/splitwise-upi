package com.splitwise.backend.dto;

import com.splitwise.backend.entity.User;

public record UserResponse(
    Long id,
    String name,
    String email,
    String upiId
) {
    public static UserResponse from(User user) {
        return new UserResponse(user.getId(), user.getName(), user.getEmail(), user.getUpiId());
    }
}
package com.splitwise.backend.dto;

import jakarta.validation.constraints.NotNull;

public record AddMemberRequest(
    @NotNull(message = "User ID is required") Long userId
) {}
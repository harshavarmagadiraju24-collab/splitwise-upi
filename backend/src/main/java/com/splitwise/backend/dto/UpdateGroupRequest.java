package com.splitwise.backend.dto;

import jakarta.validation.constraints.NotBlank;

public record UpdateGroupRequest(
    @NotBlank(message = "Group name is required") String name
) {}
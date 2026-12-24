package com.splitwise.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.List;

public record CreateGroupRequest(
    @NotBlank(message = "Group name is required") String name,
    @NotNull(message = "Creator user ID is required") Long createdByUserId,
    List<Long> memberIds
) {}
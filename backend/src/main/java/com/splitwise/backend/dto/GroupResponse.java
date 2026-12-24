package com.splitwise.backend.dto;

import com.splitwise.backend.entity.ExpenseGroup;
import java.time.LocalDateTime;
import java.util.List;

public record GroupResponse(
    Long id,
    String name,
    UserResponse createdBy,
    List<UserResponse> members,
    LocalDateTime createdAt
) {
    public static GroupResponse from(ExpenseGroup group) {
        return new GroupResponse(
            group.getId(),
            group.getName(),
            UserResponse.from(group.getCreatedBy()),
            group.getMembers().stream().map(UserResponse::from).toList(),
            group.getCreatedAt()
        );
    }
}
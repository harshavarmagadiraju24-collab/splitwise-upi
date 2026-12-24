package com.splitwise.backend.dto;

import com.splitwise.backend.entity.ExpenseItem;
import com.splitwise.backend.entity.User;

import java.math.BigDecimal;
import java.util.Comparator;
import java.util.List;

public record ExpenseItemResponse(
    Long id,
    String itemName,
    Integer quantity,
    BigDecimal amount,
    List<UserResponse> assignedUsers
) {
    public static ExpenseItemResponse from(ExpenseItem item) {
        List<UserResponse> users = item.getAssignedUsers() == null
                ? List.of()
                : item.getAssignedUsers().stream()
                        .sorted(Comparator.comparing(User::getName, String.CASE_INSENSITIVE_ORDER))
                        .map(UserResponse::from)
                        .toList();

        return new ExpenseItemResponse(
                item.getId(),
                item.getItemName(),
                item.getQuantity(),
                item.getAmount(),
                users
        );
    }
}
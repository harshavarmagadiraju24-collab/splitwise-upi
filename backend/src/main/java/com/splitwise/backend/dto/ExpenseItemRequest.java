package com.splitwise.backend.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.util.List;

public record ExpenseItemRequest(
    @NotBlank(message = "Item name is required") String itemName,
    @Min(value = 1, message = "Quantity must be at least 1") Integer quantity,
    @NotNull(message = "Item amount is required")
    @DecimalMin(value = "0.01", message = "Item amount must be positive")
    BigDecimal amount,
    @NotEmpty(message = "Assign at least one person to each item") List<Long> assignedUserIds
) {}
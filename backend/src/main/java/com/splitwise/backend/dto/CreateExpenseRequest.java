package com.splitwise.backend.dto;

import com.splitwise.backend.entity.SplitType;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public record CreateExpenseRequest(
    @NotNull(message = "Group ID is required") Long groupId,
    @NotNull(message = "Payer is required") Long paidByUserId,
    @NotBlank(message = "Description is required") String description,
    @NotNull(message = "Total amount is required")
    @DecimalMin(value = "0.01", message = "Total amount must be positive")
    BigDecimal totalAmount,
    @NotNull(message = "Split type is required") SplitType splitType,
    LocalDate expenseDate,
    @Valid List<SplitParticipantRequest> splits,
    Long receiptId,
    @DecimalMin(value = "0.00", message = "Tax cannot be negative") BigDecimal taxAmount,
    @DecimalMin(value = "0.00", message = "Discount cannot be negative") BigDecimal discountAmount,
    @Valid List<ExpenseItemRequest> items
) {}
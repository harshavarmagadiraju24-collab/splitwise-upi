package com.splitwise.backend.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;

public record CreateSettlementRequest(
    @NotNull(message = "Group ID is required") Long groupId,
    @NotNull(message = "Payer ID is required") Long payerId,
    @NotNull(message = "Payee ID is required") Long payeeId,
    @NotNull(message = "Amount is required")
    @DecimalMin(value = "0.01", message = "Amount must be greater than 0")
    BigDecimal amount
) {}
package com.splitwise.backend.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;

public record UpdateReceiptRequest(
    @NotBlank(message = "Merchant name is required") String merchantName,
    @NotNull(message = "Extracted total is required")
    @DecimalMin(value = "0.01", message = "Total must be greater than 0")
    BigDecimal extractedTotal
) {}
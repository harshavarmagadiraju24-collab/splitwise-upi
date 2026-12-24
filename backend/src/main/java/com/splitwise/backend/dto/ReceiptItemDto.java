package com.splitwise.backend.dto;

import java.math.BigDecimal;

public record ReceiptItemDto(
    String name,
    Integer quantity,
    BigDecimal amount
) {}
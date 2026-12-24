package com.splitwise.backend.dto;

import java.math.BigDecimal;

public record MemberBalanceResponse(
    Long userId,
    String userName,
    String upiId,
    BigDecimal netBalance
) {}
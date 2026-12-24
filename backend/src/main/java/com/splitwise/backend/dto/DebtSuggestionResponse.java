package com.splitwise.backend.dto;

import java.math.BigDecimal;

public record DebtSuggestionResponse(
    Long payerId,
    String payerName,
    Long payeeId,
    String payeeName,
    String payeeUpiId,
    BigDecimal amount,
    String upiDeepLink
) {}
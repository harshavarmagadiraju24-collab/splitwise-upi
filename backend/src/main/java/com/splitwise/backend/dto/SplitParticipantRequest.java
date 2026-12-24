package com.splitwise.backend.dto;

import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;

public record SplitParticipantRequest(
    @NotNull(message = "Participant userId is required") Long userId,
    BigDecimal amount,      // required only when splitType = EXACT
    BigDecimal percentage   // required only when splitType = PERCENTAGE
) {}
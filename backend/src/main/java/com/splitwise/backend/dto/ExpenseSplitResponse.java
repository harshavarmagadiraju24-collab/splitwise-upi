package com.splitwise.backend.dto;

import com.splitwise.backend.entity.ExpenseSplit;
import java.math.BigDecimal;

public record ExpenseSplitResponse(
    Long userId,
    String userName,
    BigDecimal owedAmount,
    BigDecimal percentage
) {
    public static ExpenseSplitResponse from(ExpenseSplit split) {
        return new ExpenseSplitResponse(
            split.getUser().getId(),
            split.getUser().getName(),
            split.getOwedAmount(),
            split.getPercentage()
        );
    }
}
package com.splitwise.backend.dto;

import com.splitwise.backend.entity.PaymentMode;
import com.splitwise.backend.entity.Settlement;
import com.splitwise.backend.entity.SettlementStatus;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record SettlementResponse(
    Long id,
    Long groupId,
    UserResponse payer,
    UserResponse payee,
    BigDecimal amount,
    String upiDeepLink,
    String utrReference,
    PaymentMode paymentMode,
    String paymentNote,
    String disputeReason,
    SettlementStatus status,
    LocalDateTime createdAt,
    LocalDateTime settledAt
) {
    public static SettlementResponse from(Settlement settlement) {
        return new SettlementResponse(
                settlement.getId(),
                settlement.getGroup().getId(),
                UserResponse.from(settlement.getPayer()),
                UserResponse.from(settlement.getPayee()),
                settlement.getAmount(),
                settlement.getUpiDeepLink(),
                settlement.getUtrReference(),
                settlement.getPaymentMode(),
                settlement.getPaymentNote(),
                settlement.getDisputeReason(),
                settlement.getStatus(),
                settlement.getCreatedAt(),
                settlement.getSettledAt()
        );
    }
}
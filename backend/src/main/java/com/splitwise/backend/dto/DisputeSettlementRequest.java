package com.splitwise.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record DisputeSettlementRequest(
    @NotBlank(message = "Please provide a reason for disputing this payment")
    @Size(max = 255, message = "Dispute reason must be under 255 characters")
    String reason
) {}
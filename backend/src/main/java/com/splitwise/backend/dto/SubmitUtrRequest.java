package com.splitwise.backend.dto;

import com.splitwise.backend.entity.PaymentMode;
import jakarta.validation.constraints.Size;

public record SubmitUtrRequest(
    @Size(max = 100, message = "UTR reference is too long")
    String utrReference,
    PaymentMode paymentMode,
    @Size(max = 255, message = "Payment note must be under 255 characters")
    String paymentNote
) {}
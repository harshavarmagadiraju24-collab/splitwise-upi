package com.splitwise.backend.dto;

import java.math.BigDecimal;
import java.util.List;

public record OcrExtractionResult(
    String rawText,
    String merchantName,
    BigDecimal extractedTotal,
    BigDecimal extractedTax,
    BigDecimal extractedDiscount,
    List<ReceiptItemDto> items,
    boolean success,
    String errorMessage
) {}
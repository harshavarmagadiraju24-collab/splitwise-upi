package com.splitwise.backend.dto;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.splitwise.backend.entity.OcrStatus;
import com.splitwise.backend.entity.Receipt;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record ReceiptResponse(
    Long id,
    Long uploadedByUserId,
    String uploadedByName,
    String imageUrl,
    String merchantName,
    BigDecimal extractedTotal,
    BigDecimal extractedTax,
    BigDecimal extractedDiscount,
    List<ReceiptItemDto> items,
    OcrStatus ocrStatus,
    LocalDateTime createdAt
) {
    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();

    public static ReceiptResponse from(Receipt receipt) {
        return new ReceiptResponse(
                receipt.getId(),
                receipt.getUploadedBy().getId(),
                receipt.getUploadedBy().getName(),
                receipt.getImageUrl(),
                receipt.getMerchantName(),
                receipt.getExtractedTotal(),
                receipt.getExtractedTax(),
                receipt.getExtractedDiscount(),
                parseItems(receipt.getExtractedItemsJson()),
                receipt.getOcrStatus(),
                receipt.getCreatedAt()
        );
    }

    private static List<ReceiptItemDto> parseItems(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return OBJECT_MAPPER.readValue(json, new TypeReference<>() {});
        } catch (Exception ex) {
            return List.of();
        }
    }
}
package com.splitwise.backend.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "receipts")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Receipt {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "uploaded_by", nullable = false)
    private User uploadedBy;

    @Column(name = "image_url", nullable = false, length = 500)
    private String imageUrl;

    @Column(name = "merchant_name", length = 150)
    private String merchantName;

    @Column(name = "extracted_total", precision = 12, scale = 2)
    private BigDecimal extractedTotal;

    @Column(name = "extracted_tax", precision = 12, scale = 2)
    private BigDecimal extractedTax;

    @Column(name = "extracted_discount", precision = 12, scale = 2)
    private BigDecimal extractedDiscount;

    @Column(name = "extracted_items_json", columnDefinition = "TEXT")
    private String extractedItemsJson;

    @Enumerated(EnumType.STRING)
    @Column(name = "ocr_status", nullable = false, length = 20)
    @Builder.Default
    private OcrStatus ocrStatus = OcrStatus.PENDING;

    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        if (this.createdAt == null) {
            this.createdAt = LocalDateTime.now();
        }
    }
}
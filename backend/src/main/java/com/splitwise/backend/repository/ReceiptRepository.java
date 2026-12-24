package com.splitwise.backend.repository;

import com.splitwise.backend.entity.Receipt;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface ReceiptRepository extends JpaRepository<Receipt, Long> {
    List<Receipt> findByUploadedByIdOrderByCreatedAtDesc(Long userId);
}
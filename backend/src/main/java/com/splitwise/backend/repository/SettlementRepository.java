package com.splitwise.backend.repository;

import com.splitwise.backend.entity.Settlement;
import com.splitwise.backend.entity.SettlementStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface SettlementRepository extends JpaRepository<Settlement, Long> {

    List<Settlement> findByGroupIdOrderByCreatedAtDesc(Long groupId);

    List<Settlement> findByGroupIdAndStatus(Long groupId, SettlementStatus status);

    boolean existsByUtrReferenceIgnoreCaseAndIdNot(String utrReference, Long id);

    void deleteByGroupId(Long groupId);
}
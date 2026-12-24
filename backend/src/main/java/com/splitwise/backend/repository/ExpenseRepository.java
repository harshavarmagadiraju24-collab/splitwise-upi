package com.splitwise.backend.repository;

import com.splitwise.backend.entity.Expense;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface ExpenseRepository extends JpaRepository<Expense, Long> {
    List<Expense> findByGroupIdOrderByExpenseDateDescIdDesc(Long groupId);
    boolean existsByReceiptId(Long receiptId);
}
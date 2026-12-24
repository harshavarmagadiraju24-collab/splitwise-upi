package com.splitwise.backend.dto;

import com.splitwise.backend.entity.Expense;
import com.splitwise.backend.entity.SplitType;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public record ExpenseResponse(
    Long id,
    Long groupId,
    Long receiptId,
    String description,
    BigDecimal totalAmount,
    BigDecimal taxAmount,
    BigDecimal discountAmount,
    SplitType splitType,
    LocalDate expenseDate,
    UserResponse paidBy,
    List<ExpenseSplitResponse> splits,
    List<ExpenseItemResponse> items,
    LocalDateTime createdAt
) {
    public static ExpenseResponse from(Expense expense) {
        return new ExpenseResponse(
                expense.getId(),
                expense.getGroup().getId(),
                expense.getReceipt() != null ? expense.getReceipt().getId() : null,
                expense.getDescription(),
                expense.getTotalAmount(),
                expense.getTaxAmount(),
                expense.getDiscountAmount(),
                expense.getSplitType(),
                expense.getExpenseDate(),
                UserResponse.from(expense.getPaidBy()),
                expense.getSplits().stream().map(ExpenseSplitResponse::from).toList(),
                expense.getItems() == null
                        ? List.of()
                        : expense.getItems().stream().map(ExpenseItemResponse::from).toList(),
                expense.getCreatedAt()
        );
    }
}
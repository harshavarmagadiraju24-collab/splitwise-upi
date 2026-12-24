package com.splitwise.backend.strategy;

import com.splitwise.backend.dto.SplitParticipantRequest;
import com.splitwise.backend.entity.Expense;
import com.splitwise.backend.entity.ExpenseSplit;
import com.splitwise.backend.entity.SplitType;
import com.splitwise.backend.entity.User;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Component
public class PercentageSplitStrategy implements SplitStrategy {

    private static final BigDecimal HUNDRED = new BigDecimal("100");

    @Override
    public SplitType getType() {
        return SplitType.PERCENTAGE;
    }

    @Override
    public List<ExpenseSplit> calculateSplits(
            Expense expense,
            List<SplitParticipantRequest> participants,
            Map<Long, User> memberMap) {

        BigDecimal totalPercentage = BigDecimal.ZERO;
        for (SplitParticipantRequest req : participants) {
            if (req.percentage() == null || req.percentage().compareTo(BigDecimal.ZERO) < 0) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "Percentage split requires a valid non-negative percentage for every participant");
            }
            totalPercentage = totalPercentage.add(req.percentage());
        }

        if (totalPercentage.compareTo(HUNDRED) != 0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Percentages must add up to 100 (got " + totalPercentage + ")");
        }

        BigDecimal totalAmount = expense.getTotalAmount();
        BigDecimal allocated = BigDecimal.ZERO;
        List<ExpenseSplit> result = new ArrayList<>();

        for (int i = 0; i < participants.size(); i++) {
            SplitParticipantRequest req = participants.get(i);
            BigDecimal pct = req.percentage().setScale(2, RoundingMode.HALF_UP);
            BigDecimal owed;

            if (i == participants.size() - 1) {
                owed = totalAmount.subtract(allocated);
            } else {
                owed = totalAmount.multiply(pct).divide(HUNDRED, 2, RoundingMode.HALF_UP);
                allocated = allocated.add(owed);
            }

            result.add(ExpenseSplit.builder()
                    .expense(expense)
                    .user(memberMap.get(req.userId()))
                    .owedAmount(owed)
                    .percentage(pct)
                    .build());
        }

        return result;
    }
}
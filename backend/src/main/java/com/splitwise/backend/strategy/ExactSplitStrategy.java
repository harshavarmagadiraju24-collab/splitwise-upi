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
public class ExactSplitStrategy implements SplitStrategy {

    @Override
    public SplitType getType() {
        return SplitType.EXACT;
    }

    @Override
    public List<ExpenseSplit> calculateSplits(
            Expense expense,
            List<SplitParticipantRequest> participants,
            Map<Long, User> memberMap) {

        BigDecimal sum = BigDecimal.ZERO;
        List<ExpenseSplit> result = new ArrayList<>();

        for (SplitParticipantRequest req : participants) {
            if (req.amount() == null || req.amount().compareTo(BigDecimal.ZERO) < 0) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "Exact split requires a valid non-negative amount for every participant");
            }
            BigDecimal owed = req.amount().setScale(2, RoundingMode.HALF_UP);
            sum = sum.add(owed);

            result.add(ExpenseSplit.builder()
                    .expense(expense)
                    .user(memberMap.get(req.userId()))
                    .owedAmount(owed)
                    .build());
        }

        if (sum.compareTo(expense.getTotalAmount()) != 0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Exact split amounts (" + sum + ") must equal total amount (" + expense.getTotalAmount() + ")");
        }

        return result;
    }
}
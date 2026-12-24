package com.splitwise.backend.strategy;

import com.splitwise.backend.dto.SplitParticipantRequest;
import com.splitwise.backend.entity.Expense;
import com.splitwise.backend.entity.ExpenseSplit;
import com.splitwise.backend.entity.SplitType;
import com.splitwise.backend.entity.User;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Component
public class EqualSplitStrategy implements SplitStrategy {

    @Override
    public SplitType getType() {
        return SplitType.EQUAL;
    }

    @Override
    public List<ExpenseSplit> calculateSplits(
            Expense expense,
            List<SplitParticipantRequest> participants,
            Map<Long, User> memberMap) {

        int count = participants.size();
        long totalPaise = expense.getTotalAmount()
                .setScale(2, RoundingMode.HALF_UP)
                .movePointRight(2)
                .longValueExact();

        long basePaise = totalPaise / count;
        long remainder = totalPaise % count;

        List<ExpenseSplit> result = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            long sharePaise = basePaise + (i < remainder ? 1 : 0);
            User user = memberMap.get(participants.get(i).userId());

            result.add(ExpenseSplit.builder()
                    .expense(expense)
                    .user(user)
                    .owedAmount(BigDecimal.valueOf(sharePaise, 2))
                    .build());
        }
        return result;
    }
}
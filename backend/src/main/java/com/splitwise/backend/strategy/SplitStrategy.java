package com.splitwise.backend.strategy;

import com.splitwise.backend.dto.SplitParticipantRequest;
import com.splitwise.backend.entity.Expense;
import com.splitwise.backend.entity.ExpenseSplit;
import com.splitwise.backend.entity.SplitType;
import com.splitwise.backend.entity.User;
import java.util.List;
import java.util.Map;

public interface SplitStrategy {
    SplitType getType();
    List<ExpenseSplit> calculateSplits(
        Expense expense,
        List<SplitParticipantRequest> participants,
        Map<Long, User> memberMap
    );
}

package com.splitwise.backend.dto;

import java.util.List;

public record GroupBalanceResponse(
    Long groupId,
    String groupName,
    List<MemberBalanceResponse> balances,
    List<DebtSuggestionResponse> simplifiedDebts
) {}
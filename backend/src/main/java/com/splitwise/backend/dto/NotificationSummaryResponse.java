package com.splitwise.backend.dto;

import java.util.List;

public record NotificationSummaryResponse(
    long unreadCount,
    List<NotificationResponse> notifications
) {}
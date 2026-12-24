package com.splitwise.backend.event;

import com.splitwise.backend.entity.NotificationType;

import java.util.List;

public record NotificationEvent(
    List<Long> recipientUserIds,
    NotificationType type,
    String title,
    String message,
    Long groupId
) {}
package com.splitwise.backend.dto;

import com.splitwise.backend.entity.Notification;
import com.splitwise.backend.entity.NotificationType;

import java.time.LocalDateTime;

public record NotificationResponse(
    Long id,
    NotificationType type,
    String title,
    String message,
    Long groupId,
    boolean read,
    LocalDateTime createdAt
) {
    public static NotificationResponse from(Notification notification) {
        return new NotificationResponse(
                notification.getId(),
                notification.getType(),
                notification.getTitle(),
                notification.getMessage(),
                notification.getGroupId(),
                notification.isRead(),
                notification.getCreatedAt()
        );
    }
}
package com.splitwise.backend.controller;

import com.splitwise.backend.dto.NotificationResponse;
import com.splitwise.backend.dto.NotificationSummaryResponse;
import com.splitwise.backend.dto.SendReminderRequest;
import com.splitwise.backend.service.NotificationService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService notificationService;

    @GetMapping
    public NotificationSummaryResponse getMyNotifications(Authentication authentication) {
        return notificationService.getMyNotifications(authentication.getName());
    }

    @PatchMapping("/{notificationId}/read")
    public NotificationResponse markAsRead(
            @PathVariable Long notificationId,
            Authentication authentication) {
        return notificationService.markAsRead(notificationId, authentication.getName());
    }

    @PatchMapping("/read-all")
    public NotificationSummaryResponse markAllAsRead(Authentication authentication) {
        return notificationService.markAllAsRead(authentication.getName());
    }

    @DeleteMapping("/{notificationId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteNotification(
            @PathVariable Long notificationId,
            Authentication authentication) {
        notificationService.deleteNotification(notificationId, authentication.getName());
    }

    @PostMapping("/remind")
    @ResponseStatus(HttpStatus.CREATED)
    public NotificationResponse sendPaymentReminder(
            @Valid @RequestBody SendReminderRequest request,
            Authentication authentication) {
        return notificationService.sendPaymentReminder(request, authentication.getName());
    }
}
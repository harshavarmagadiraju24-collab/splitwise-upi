package com.splitwise.backend.service;

import com.splitwise.backend.dto.NotificationResponse;
import com.splitwise.backend.dto.NotificationSummaryResponse;
import com.splitwise.backend.dto.SendReminderRequest;
import com.splitwise.backend.entity.ExpenseGroup;
import com.splitwise.backend.entity.Notification;
import com.splitwise.backend.entity.NotificationType;
import com.splitwise.backend.entity.User;
import com.splitwise.backend.repository.ExpenseGroupRepository;
import com.splitwise.backend.repository.NotificationRepository;
import com.splitwise.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.RoundingMode;
import java.util.List;

@Service
@RequiredArgsConstructor
public class NotificationService {

    private final NotificationRepository notificationRepository;
    private final UserRepository userRepository;
    private final ExpenseGroupRepository expenseGroupRepository;

    @Transactional(readOnly = true)
    public NotificationSummaryResponse getMyNotifications(String currentUserEmail) {
        User currentUser = findUserByEmail(currentUserEmail);
        long unreadCount = notificationRepository.countByRecipientIdAndReadFalse(currentUser.getId());
        List<NotificationResponse> list = notificationRepository
                .findTop50ByRecipientIdOrderByCreatedAtDesc(currentUser.getId())
                .stream()
                .map(NotificationResponse::from)
                .toList();

        return new NotificationSummaryResponse(unreadCount, list);
    }

    @Transactional
    public NotificationResponse markAsRead(Long notificationId, String currentUserEmail) {
        User currentUser = findUserByEmail(currentUserEmail);
        Notification notification = notificationRepository.findById(notificationId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Notification not found"));

        if (!notification.getRecipient().getId().equals(currentUser.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You cannot modify another user's notification");
        }

        if (!notification.isRead()) {
            notification.setRead(true);
            notification = notificationRepository.save(notification);
        }
        return NotificationResponse.from(notification);
    }

    @Transactional
    public NotificationSummaryResponse markAllAsRead(String currentUserEmail) {
        User currentUser = findUserByEmail(currentUserEmail);
        notificationRepository.markAllAsRead(currentUser.getId());
        return getMyNotifications(currentUserEmail);
    }

    @Transactional
    public void deleteNotification(Long notificationId, String currentUserEmail) {
        User currentUser = findUserByEmail(currentUserEmail);
        Notification notification = notificationRepository.findById(notificationId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Notification not found"));

        if (!notification.getRecipient().getId().equals(currentUser.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You cannot delete another user's notification");
        }

        notificationRepository.delete(notification);
    }

    @Transactional
    public NotificationResponse sendPaymentReminder(SendReminderRequest request, String currentUserEmail) {
        User sender = findUserByEmail(currentUserEmail);
        ExpenseGroup group = expenseGroupRepository.findById(request.groupId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Group not found"));

        boolean senderInGroup = group.getMembers().stream().anyMatch(m -> m.getId().equals(sender.getId()));
        if (!senderInGroup) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not a member of this group");
        }

        User payer = group.getMembers().stream()
                .filter(m -> m.getId().equals(request.payerId()))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Target user is not in this group"));

        if (payer.getId().equals(sender.getId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "You cannot send a payment reminder to yourself");
        }

        String formattedAmount = request.amount().setScale(2, RoundingMode.HALF_UP).toPlainString();
        String upiSuffix = (sender.getUpiId() != null && !sender.getUpiId().isBlank())
                ? " (UPI: " + sender.getUpiId().trim() + ")"
                : "";

        Notification reminder = Notification.builder()
                .recipient(payer)
                .type(NotificationType.PAYMENT_REMINDER)
                .title("Payment Reminder — " + group.getName())
                .message(sender.getName() + " reminded you to pay ₹" + formattedAmount + upiSuffix + ".")
                .groupId(group.getId())
                .read(false)
                .build();

        return NotificationResponse.from(notificationRepository.save(reminder));
    }

    private User findUserByEmail(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Authenticated user not found"));
    }
}
package com.splitwise.backend.event;

import com.splitwise.backend.entity.Notification;
import com.splitwise.backend.entity.User;
import com.splitwise.backend.repository.NotificationRepository;
import com.splitwise.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

@Component
@RequiredArgsConstructor
public class NotificationEventListener {

    private final NotificationRepository notificationRepository;
    private final UserRepository userRepository;

    @EventListener
    public void handleNotificationEvent(NotificationEvent event) {
        if (event == null || event.recipientUserIds() == null || event.recipientUserIds().isEmpty()) {
            return;
        }

        Set<Long> uniqueIds = new LinkedHashSet<>(event.recipientUserIds());
        List<User> recipients = userRepository.findAllById(uniqueIds);
        if (recipients.isEmpty()) {
            return;
        }

        List<Notification> batch = recipients.stream()
                .map(user -> Notification.builder()
                        .recipient(user)
                        .type(event.type())
                        .title(event.title())
                        .message(event.message())
                        .groupId(event.groupId())
                        .read(false)
                        .build())
                .toList();

        notificationRepository.saveAll(batch);
    }
}
package com.splitwise.backend.service;

import com.splitwise.backend.dto.CreateGroupRequest;
import com.splitwise.backend.dto.GroupBalanceResponse;
import com.splitwise.backend.dto.GroupResponse;
import com.splitwise.backend.dto.MemberBalanceResponse;
import com.splitwise.backend.dto.UpdateGroupRequest;
import com.splitwise.backend.entity.Expense;
import com.splitwise.backend.entity.ExpenseGroup;
import com.splitwise.backend.entity.NotificationType;
import com.splitwise.backend.entity.User;
import com.splitwise.backend.event.NotificationEvent;
import com.splitwise.backend.repository.ExpenseGroupRepository;
import com.splitwise.backend.repository.ExpenseRepository;
import com.splitwise.backend.repository.SettlementRepository;
import com.splitwise.backend.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class ExpenseGroupService {

    private final ExpenseGroupRepository expenseGroupRepository;
    private final UserRepository userRepository;
    private final ExpenseRepository expenseRepository;
    private final SettlementRepository settlementRepository;
    private final SettlementService settlementService;
    private final ApplicationEventPublisher eventPublisher;

    @Transactional
    public GroupResponse createGroup(CreateGroupRequest request) {
        User creator = userRepository.findById(request.createdByUserId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Creator user not found"));

        Set<User> members = new HashSet<>();
        members.add(creator);

        if (request.memberIds() != null && !request.memberIds().isEmpty()) {
            List<User> foundUsers = userRepository.findAllById(request.memberIds());
            if (foundUsers.size() != new HashSet<>(request.memberIds()).size()) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "One or more member users not found");
            }
            members.addAll(foundUsers);
        }

        ExpenseGroup group = ExpenseGroup.builder()
                .name(request.name().trim())
                .createdBy(creator)
                .members(members)
                .build();

        ExpenseGroup saved = expenseGroupRepository.save(group);

        List<Long> otherMemberIds = saved.getMembers().stream()
                .map(User::getId)
                .filter(id -> !id.equals(creator.getId()))
                .toList();

        if (!otherMemberIds.isEmpty()) {
            eventPublisher.publishEvent(new NotificationEvent(
                    otherMemberIds,
                    NotificationType.GROUP_ADDED,
                    "Added to " + saved.getName(),
                    creator.getName() + " added you to the group \"" + saved.getName() + "\".",
                    saved.getId()
            ));
        }

        return GroupResponse.from(saved);
    }

    @Transactional
    public GroupResponse addMember(Long groupId, Long userId) {
        ExpenseGroup group = expenseGroupRepository.findById(groupId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Group not found"));

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));

        boolean alreadyMember = group.getMembers().stream().anyMatch(m -> m.getId().equals(userId));
        group.getMembers().add(user);
        ExpenseGroup saved = expenseGroupRepository.save(group);

        if (!alreadyMember) {
            eventPublisher.publishEvent(new NotificationEvent(
                    List.of(user.getId()),
                    NotificationType.GROUP_ADDED,
                    "Added to " + saved.getName(),
                    "You were added to the group \"" + saved.getName() + "\".",
                    saved.getId()
            ));
        }

        return GroupResponse.from(saved);
    }

    @Transactional(readOnly = true)
    public GroupResponse getGroupById(Long groupId) {
        ExpenseGroup group = expenseGroupRepository.findById(groupId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Group not found"));
        return GroupResponse.from(group);
    }

    @Transactional(readOnly = true)
    public List<GroupResponse> getGroups(Long userId) {
        List<ExpenseGroup> groups = (userId != null)
                ? expenseGroupRepository.findByMembers_Id(userId)
                : expenseGroupRepository.findAll();

        return groups.stream()
                .map(GroupResponse::from)
                .toList();
    }

    @Transactional
    public GroupResponse renameGroup(Long groupId, UpdateGroupRequest request, String currentUserEmail) {
        ExpenseGroup group = expenseGroupRepository.findById(groupId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Group not found"));

        if (!group.getCreatedBy().getEmail().equalsIgnoreCase(currentUserEmail)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the group creator can rename the group");
        }

        group.setName(request.name().trim());
        return GroupResponse.from(expenseGroupRepository.save(group));
    }

    @Transactional
    public GroupResponse removeMember(Long groupId, Long memberId, String currentUserEmail) {
        ExpenseGroup group = expenseGroupRepository.findById(groupId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Group not found"));

        User target = group.getMembers().stream()
                .filter(u -> u.getId().equals(memberId))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User is not a member of this group"));

        boolean isCreator = group.getCreatedBy().getEmail().equalsIgnoreCase(currentUserEmail);
        boolean isSelf = target.getEmail().equalsIgnoreCase(currentUserEmail);
        if (!isCreator && !isSelf) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Only the group creator or the member themselves can remove this member"
            );
        }

        if (group.getCreatedBy().getId().equals(memberId)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Group creator cannot be removed. Delete the group instead."
            );
        }

        GroupBalanceResponse balanceSummary = settlementService.getGroupBalances(groupId);
        BigDecimal memberNet = balanceSummary.balances().stream()
                .filter(b -> b.userId().equals(memberId))
                .map(MemberBalanceResponse::netBalance)
                .findFirst()
                .orElse(BigDecimal.ZERO);

        if (memberNet.abs().compareTo(new BigDecimal("0.01")) >= 0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Cannot remove " + target.getName() + " while net balance is non-zero (₹" + memberNet.toPlainString() + "). Settle up first."
            );
        }

        group.getMembers().removeIf(u -> u.getId().equals(memberId));
        return GroupResponse.from(expenseGroupRepository.save(group));
    }

    @Transactional
    public void deleteGroup(Long groupId, String currentUserEmail) {
        ExpenseGroup group = expenseGroupRepository.findById(groupId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Group not found"));

        if (!group.getCreatedBy().getEmail().equalsIgnoreCase(currentUserEmail)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the group creator can delete the group");
        }

        settlementRepository.deleteByGroupId(groupId);
        List<Expense> expenses = expenseRepository.findByGroupIdOrderByExpenseDateDescIdDesc(groupId);
        expenseRepository.deleteAll(expenses);
        expenseRepository.flush();

        group.getMembers().clear();
        expenseGroupRepository.flush();

        expenseGroupRepository.delete(group);
    }
}
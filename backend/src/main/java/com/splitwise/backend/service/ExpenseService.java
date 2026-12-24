package com.splitwise.backend.service;

import com.splitwise.backend.dto.CreateExpenseRequest;
import com.splitwise.backend.dto.ExpenseItemRequest;
import com.splitwise.backend.dto.ExpenseResponse;
import com.splitwise.backend.dto.SplitParticipantRequest;
import com.splitwise.backend.dto.UpdateExpenseRequest;
import com.splitwise.backend.entity.Expense;
import com.splitwise.backend.entity.ExpenseGroup;
import com.splitwise.backend.entity.ExpenseItem;
import com.splitwise.backend.entity.ExpenseSplit;
import com.splitwise.backend.entity.NotificationType;
import com.splitwise.backend.entity.Receipt;
import com.splitwise.backend.entity.SplitType;
import com.splitwise.backend.entity.User;
import com.splitwise.backend.event.NotificationEvent;
import com.splitwise.backend.repository.ExpenseGroupRepository;
import com.splitwise.backend.repository.ExpenseRepository;
import com.splitwise.backend.repository.ReceiptRepository;
import com.splitwise.backend.strategy.SplitStrategy;
import com.splitwise.backend.strategy.SplitStrategyFactory;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ExpenseService {

    private final ExpenseRepository expenseRepository;
    private final ExpenseGroupRepository expenseGroupRepository;
    private final ReceiptRepository receiptRepository;
    private final SplitStrategyFactory splitStrategyFactory;
    private final ApplicationEventPublisher eventPublisher;

    @Transactional
    public ExpenseResponse createExpense(CreateExpenseRequest request) {
        ExpenseGroup group = expenseGroupRepository.findById(request.groupId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Group not found"));

        Map<Long, User> memberMap = group.getMembers().stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));

        User payer = memberMap.get(request.paidByUserId());
        if (payer == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Payer must be a member of the group");
        }

        Receipt receipt = null;
        if (request.receiptId() != null) {
            receipt = receiptRepository.findById(request.receiptId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Receipt not found"));
        }

        Expense expense = Expense.builder()
                .group(group)
                .paidBy(payer)
                .receipt(receipt)
                .description(request.description().trim())
                .totalAmount(request.totalAmount().setScale(2, RoundingMode.HALF_UP))
                .splitType(request.splitType())
                .expenseDate(request.expenseDate() != null ? request.expenseDate() : LocalDate.now())
                .build();

        applySplitsAndItems(
                expense,
                request.splitType(),
                request.splits(),
                request.items(),
                request.taxAmount(),
                request.discountAmount(),
                memberMap
        );

        Expense saved = expenseRepository.save(expense);

        String totalStr = saved.getTotalAmount().setScale(2, RoundingMode.HALF_UP).toPlainString();
        for (ExpenseSplit split : saved.getSplits()) {
            if (!split.getUser().getId().equals(payer.getId())) {
                String shareStr = split.getOwedAmount().setScale(2, RoundingMode.HALF_UP).toPlainString();
                eventPublisher.publishEvent(new NotificationEvent(
                        List.of(split.getUser().getId()),
                        NotificationType.EXPENSE_ADDED,
                        "New Expense in " + group.getName(),
                        payer.getName() + " added \"" + saved.getDescription() + "\" (₹" + totalStr + "). Your share: ₹" + shareStr + ".",
                        group.getId()
                ));
            }
        }

        return ExpenseResponse.from(saved);
    }

    @Transactional(readOnly = true)
    public List<ExpenseResponse> getExpensesByGroup(Long groupId) {
        if (!expenseGroupRepository.existsById(groupId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Group not found");
        }

        return expenseRepository.findByGroupIdOrderByExpenseDateDescIdDesc(groupId)
                .stream()
                .map(ExpenseResponse::from)
                .toList();
    }

    @Transactional
    public ExpenseResponse updateExpense(Long expenseId, UpdateExpenseRequest request, String currentUserEmail) {
        Expense expense = expenseRepository.findById(expenseId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Expense not found"));

        ExpenseGroup group = expense.getGroup();
        boolean isPayer = expense.getPaidBy().getEmail().equalsIgnoreCase(currentUserEmail);
        boolean isGroupCreator = group.getCreatedBy().getEmail().equalsIgnoreCase(currentUserEmail);
        if (!isPayer && !isGroupCreator) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Only the payer or group creator can edit this expense"
            );
        }

        Map<Long, User> memberMap = group.getMembers().stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));

        User newPayer = memberMap.get(request.paidByUserId());
        if (newPayer == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Payer must be a member of the group");
        }

        Receipt receipt = null;
        if (request.receiptId() != null) {
            receipt = receiptRepository.findById(request.receiptId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Receipt not found"));
        }

        expense.setPaidBy(newPayer);
        expense.setDescription(request.description().trim());
        expense.setTotalAmount(request.totalAmount().setScale(2, RoundingMode.HALF_UP));
        expense.setSplitType(request.splitType());
        expense.setExpenseDate(request.expenseDate() != null ? request.expenseDate() : LocalDate.now());
        expense.setReceipt(receipt);

        // Flush deletions first so unique constraints never collide when re-inserting splits/items
        expense.getSplits().clear();
        expense.getItems().clear();
        expenseRepository.flush();

        applySplitsAndItems(
                expense,
                request.splitType(),
                request.splits(),
                request.items(),
                request.taxAmount(),
                request.discountAmount(),
                memberMap
        );

        Expense saved = expenseRepository.save(expense);

        String totalStr = saved.getTotalAmount().setScale(2, RoundingMode.HALF_UP).toPlainString();
        for (ExpenseSplit split : saved.getSplits()) {
            if (!split.getUser().getEmail().equalsIgnoreCase(currentUserEmail)) {
                String shareStr = split.getOwedAmount().setScale(2, RoundingMode.HALF_UP).toPlainString();
                eventPublisher.publishEvent(new NotificationEvent(
                        List.of(split.getUser().getId()),
                        NotificationType.EXPENSE_UPDATED,
                        "Expense Updated in " + group.getName(),
                        "\"" + saved.getDescription() + "\" was updated to ₹" + totalStr + ". Your new share: ₹" + shareStr + ".",
                        group.getId()
                ));
            }
        }

        return ExpenseResponse.from(saved);
    }

    @Transactional
    public void deleteExpense(Long expenseId, String currentUserEmail) {
        Expense expense = expenseRepository.findById(expenseId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Expense not found"));

        boolean isPayer = expense.getPaidBy().getEmail().equalsIgnoreCase(currentUserEmail);
        boolean isGroupCreator = expense.getGroup().getCreatedBy().getEmail().equalsIgnoreCase(currentUserEmail);
        if (!isPayer && !isGroupCreator) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Only the payer or group creator can delete this expense"
            );
        }

        Long groupId = expense.getGroup().getId();
        String groupName = expense.getGroup().getName();
        String desc = expense.getDescription();
        String totalStr = expense.getTotalAmount().setScale(2, RoundingMode.HALF_UP).toPlainString();

        List<Long> recipientIds = expense.getSplits().stream()
                .map(ExpenseSplit::getUser)
                .filter(u -> !u.getEmail().equalsIgnoreCase(currentUserEmail))
                .map(User::getId)
                .toList();

        expenseRepository.delete(expense);

        if (!recipientIds.isEmpty()) {
            eventPublisher.publishEvent(new NotificationEvent(
                    recipientIds,
                    NotificationType.EXPENSE_DELETED,
                    "Expense Deleted in " + groupName,
                    "Expense \"" + desc + "\" (₹" + totalStr + ") was deleted. Balances have been updated.",
                    groupId
            ));
        }
    }

    private void applySplitsAndItems(
            Expense expense,
            SplitType splitType,
            List<SplitParticipantRequest> splitsRequest,
            List<ExpenseItemRequest> itemsRequest,
            BigDecimal taxAmount,
            BigDecimal discountAmount,
            Map<Long, User> memberMap) {

        if (splitType == SplitType.ITEMIZED) {
            buildItemizedExpense(expense, itemsRequest, taxAmount, discountAmount, memberMap);
            return;
        }

        if (splitsRequest == null || splitsRequest.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "At least one split participant is required");
        }

        expense.setTaxAmount(null);
        expense.setDiscountAmount(null);

        SplitStrategy strategy = splitStrategyFactory.getStrategy(splitType);
        if (strategy == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported split type: " + splitType);
        }
        List<ExpenseSplit> calculatedSplits = strategy.calculateSplits(expense, splitsRequest, memberMap);
        expense.getSplits().addAll(calculatedSplits);
    }

    private void buildItemizedExpense(
            Expense expense,
            List<ExpenseItemRequest> itemsRequest,
            BigDecimal taxAmount,
            BigDecimal discountAmount,
            Map<Long, User> memberMap) {

        if (itemsRequest == null || itemsRequest.isEmpty()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Add at least one bill item for an ITEMIZED split"
            );
        }

        BigDecimal tax = (taxAmount != null ? taxAmount : BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
        BigDecimal discount = (discountAmount != null ? discountAmount : BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
        if (tax.compareTo(BigDecimal.ZERO) < 0 || discount.compareTo(BigDecimal.ZERO) < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tax and discount cannot be negative");
        }

        Map<Long, BigDecimal> userSubtotals = new LinkedHashMap<>();
        BigDecimal itemsSubtotal = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        List<ExpenseItem> itemEntities = new ArrayList<>();

        for (ExpenseItemRequest reqItem : itemsRequest) {
            if (reqItem.assignedUserIds() == null || reqItem.assignedUserIds().isEmpty()) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Assign at least one member to \"" + reqItem.itemName() + "\""
                );
            }

            List<User> assignedSorted = reqItem.assignedUserIds().stream()
                    .distinct()
                    .map(uid -> {
                        User u = memberMap.get(uid);
                        if (u == null) {
                            throw new ResponseStatusException(
                                    HttpStatus.BAD_REQUEST,
                                    "User ID " + uid + " is not a member of this group"
                            );
                        }
                        return u;
                    })
                    .sorted(Comparator.comparing(User::getId))
                    .toList();

            BigDecimal itemAmt = reqItem.amount().setScale(2, RoundingMode.HALF_UP);
            itemsSubtotal = itemsSubtotal.add(itemAmt);

            int qty = (reqItem.quantity() != null && reqItem.quantity() > 0) ? reqItem.quantity() : 1;

            ExpenseItem entity = ExpenseItem.builder()
                    .expense(expense)
                    .itemName(reqItem.itemName().trim())
                    .quantity(qty)
                    .amount(itemAmt)
                    .assignedUsers(new LinkedHashSet<>(assignedSorted))
                    .build();
            itemEntities.add(entity);

            // Split this item evenly across its assigned eaters to the exact paisa
            int count = assignedSorted.size();
            BigDecimal baseShare = itemAmt.divide(BigDecimal.valueOf(count), 2, RoundingMode.DOWN);
            int remainderPaise = itemAmt
                    .subtract(baseShare.multiply(BigDecimal.valueOf(count)))
                    .movePointRight(2)
                    .intValueExact();

            for (int i = 0; i < count; i++) {
                BigDecimal share = (i < remainderPaise)
                        ? baseShare.add(new BigDecimal("0.01"))
                        : baseShare;
                userSubtotals.merge(assignedSorted.get(i).getId(), share, BigDecimal::add);
            }
        }

        BigDecimal computedTotal = itemsSubtotal.add(tax).subtract(discount).setScale(2, RoundingMode.HALF_UP);
        if (computedTotal.compareTo(new BigDecimal("0.01")) < 0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Total after discount must be at least ₹0.01"
            );
        }

        expense.setTaxAmount(tax);
        expense.setDiscountAmount(discount);
        expense.setTotalAmount(computedTotal);
        expense.getItems().addAll(itemEntities);

        // Allocate tax & discount pro-rata to each user's item subtotal; largest eater absorbs ±₹0.01 rounding
        var entries = new ArrayList<>(userSubtotals.entrySet());
        entries.sort(Comparator.comparing(Map.Entry::getValue));

        BigDecimal allocated = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        List<ExpenseSplit> calculatedSplits = new ArrayList<>();

        for (int i = 0; i < entries.size(); i++) {
            Map.Entry<Long, BigDecimal> entry = entries.get(i);
            User user = memberMap.get(entry.getKey());
            BigDecimal finalShare;

            if (i == entries.size() - 1) {
                finalShare = computedTotal.subtract(allocated).setScale(2, RoundingMode.HALF_UP);
            } else {
                finalShare = entry.getValue()
                        .multiply(computedTotal)
                        .divide(itemsSubtotal, 2, RoundingMode.HALF_UP);
                allocated = allocated.add(finalShare);
            }

            calculatedSplits.add(ExpenseSplit.builder()
                    .expense(expense)
                    .user(user)
                    .owedAmount(finalShare)
                    .percentage(null)
                    .build());
        }

        expense.getSplits().addAll(calculatedSplits);
    }
}
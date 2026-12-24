package com.splitwise.backend.service;

import com.splitwise.backend.dto.CreateSettlementRequest;
import com.splitwise.backend.dto.DebtSuggestionResponse;
import com.splitwise.backend.dto.DisputeSettlementRequest;
import com.splitwise.backend.dto.GroupBalanceResponse;
import com.splitwise.backend.dto.MemberBalanceResponse;
import com.splitwise.backend.dto.SettlementResponse;
import com.splitwise.backend.dto.SubmitUtrRequest;
import com.splitwise.backend.entity.Expense;
import com.splitwise.backend.entity.ExpenseGroup;
import com.splitwise.backend.entity.ExpenseSplit;
import com.splitwise.backend.entity.NotificationType;
import com.splitwise.backend.entity.PaymentMode;
import com.splitwise.backend.entity.Settlement;
import com.splitwise.backend.entity.SettlementStatus;
import com.splitwise.backend.entity.User;
import com.splitwise.backend.event.NotificationEvent;
import com.splitwise.backend.repository.ExpenseGroupRepository;
import com.splitwise.backend.repository.ExpenseRepository;
import com.splitwise.backend.repository.SettlementRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.PriorityQueue;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class SettlementService {

    private static final BigDecimal EPSILON = new BigDecimal("0.01");
    private static final Pattern UTR_PATTERN = Pattern.compile("^[A-Za-z0-9]{8,30}$");

    private final ExpenseGroupRepository expenseGroupRepository;
    private final ExpenseRepository expenseRepository;
    private final SettlementRepository settlementRepository;
    private final ApplicationEventPublisher eventPublisher;

    @Transactional(readOnly = true)
    public GroupBalanceResponse getGroupBalances(Long groupId) {
        ExpenseGroup group = expenseGroupRepository.findById(groupId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Group not found"));

        Map<Long, User> memberMap = group.getMembers().stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));

        Map<Long, BigDecimal> netBalances = new HashMap<>();
        for (Long memberId : memberMap.keySet()) {
            netBalances.put(memberId, BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP));
        }

        List<Expense> expenses = expenseRepository.findByGroupIdOrderByExpenseDateDescIdDesc(groupId);
        for (Expense expense : expenses) {
            Long payerId = expense.getPaidBy().getId();
            netBalances.merge(payerId, expense.getTotalAmount(), BigDecimal::add);

            for (ExpenseSplit split : expense.getSplits()) {
                Long debtorId = split.getUser().getId();
                netBalances.merge(debtorId, split.getOwedAmount().negate(), BigDecimal::add);
            }
        }

        List<Settlement> settledList = settlementRepository.findByGroupIdAndStatus(groupId, SettlementStatus.SETTLED);
        for (Settlement settlement : settledList) {
            netBalances.merge(settlement.getPayer().getId(), settlement.getAmount(), BigDecimal::add);
            netBalances.merge(settlement.getPayee().getId(), settlement.getAmount().negate(), BigDecimal::add);
        }

        List<MemberBalanceResponse> balances = memberMap.values().stream()
                .sorted(Comparator.comparing(User::getName, String.CASE_INSENSITIVE_ORDER))
                .map(user -> new MemberBalanceResponse(
                        user.getId(),
                        user.getName(),
                        user.getUpiId(),
                        netBalances.getOrDefault(user.getId(), BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP)
                ))
                .toList();

        List<DebtSuggestionResponse> simplifiedDebts = simplifyDebts(group.getName(), memberMap, netBalances);

        return new GroupBalanceResponse(group.getId(), group.getName(), balances, simplifiedDebts);
    }

    @Transactional
    public SettlementResponse initiateSettlement(CreateSettlementRequest request, String currentUserEmail) {
        ExpenseGroup group = expenseGroupRepository.findById(request.groupId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Group not found"));

        if (request.payerId().equals(request.payeeId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Payer and payee cannot be the same user");
        }

        Map<Long, User> memberMap = group.getMembers().stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));

        User payer = memberMap.get(request.payerId());
        User payee = memberMap.get(request.payeeId());
        if (payer == null || payee == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Both payer and payee must be members of the group");
        }

        boolean isPayer = payer.getEmail().equalsIgnoreCase(currentUserEmail);
        boolean isPayee = payee.getEmail().equalsIgnoreCase(currentUserEmail);
        boolean isCreator = group.getCreatedBy().getEmail().equalsIgnoreCase(currentUserEmail);
        if (!isPayer && !isPayee && !isCreator) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Only the payer, payee, or group creator can initiate this settlement"
            );
        }

        BigDecimal amount = request.amount().setScale(2, RoundingMode.HALF_UP);
        String upiLink = buildUpiDeepLink(payee, amount, "Splitwise " + group.getName());

        Settlement settlement = Settlement.builder()
                .group(group)
                .payer(payer)
                .payee(payee)
                .amount(amount)
                .upiDeepLink(upiLink)
                .paymentMode(PaymentMode.UPI)
                .status(SettlementStatus.PENDING)
                .build();

        return SettlementResponse.from(settlementRepository.save(settlement));
    }

    @Transactional
    public SettlementResponse submitUtr(Long settlementId, SubmitUtrRequest request, String currentUserEmail) {
        Settlement settlement = settlementRepository.findById(settlementId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Settlement not found"));

        if (!settlement.getPayer().getEmail().equalsIgnoreCase(currentUserEmail)) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Only the payer (" + settlement.getPayer().getName() + ") can mark this settlement as paid"
            );
        }

        if (settlement.getStatus() != SettlementStatus.PENDING && settlement.getStatus() != SettlementStatus.DISPUTED) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Only PENDING or DISPUTED settlements can be marked as paid"
            );
        }

        PaymentMode mode = (request != null && request.paymentMode() != null)
                ? request.paymentMode()
                : PaymentMode.UPI;

        String cleanedUtr = null;
        if (request != null && request.utrReference() != null && !request.utrReference().isBlank()) {
            cleanedUtr = request.utrReference().trim();
            if (!UTR_PATTERN.matcher(cleanedUtr).matches()) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "UTR reference must be 8–30 alphanumeric characters with no spaces"
                );
            }
            if (settlementRepository.existsByUtrReferenceIgnoreCaseAndIdNot(cleanedUtr, settlementId)) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT,
                        "This UTR reference has already been used for another settlement"
                );
            }
        }

        String cleanedNote = (request != null && request.paymentNote() != null && !request.paymentNote().isBlank())
                ? request.paymentNote().trim()
                : null;

        settlement.setPaymentMode(mode);
        settlement.setUtrReference(cleanedUtr);
        settlement.setPaymentNote(cleanedNote);
        settlement.setDisputeReason(null);
        settlement.setStatus(SettlementStatus.PAID_UNVERIFIED);

        Settlement saved = settlementRepository.save(settlement);

        String amt = saved.getAmount().setScale(2, RoundingMode.HALF_UP).toPlainString();
        String utrPart = (cleanedUtr != null) ? " (UTR: " + cleanedUtr + ")" : "";
        eventPublisher.publishEvent(new NotificationEvent(
                List.of(saved.getPayee().getId()),
                NotificationType.PAYMENT_MARKED_PAID,
                "Verify Payment — " + saved.getGroup().getName(),
                saved.getPayer().getName() + " marked ₹" + amt + " as paid via " + mode + utrPart + ". Please accept or dispute.",
                saved.getGroup().getId()
        ));

        return SettlementResponse.from(saved);
    }

    @Transactional
    public SettlementResponse confirmSettlement(Long settlementId, String currentUserEmail) {
        Settlement settlement = settlementRepository.findById(settlementId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Settlement not found"));

        boolean isPayer = settlement.getPayer().getEmail().equalsIgnoreCase(currentUserEmail);
        boolean isPayee = settlement.getPayee().getEmail().equalsIgnoreCase(currentUserEmail);
        boolean isCreator = settlement.getGroup().getCreatedBy().getEmail().equalsIgnoreCase(currentUserEmail);

        if (isPayer) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "You cannot accept your own payment. Wait for " + settlement.getPayee().getName() + " to confirm."
            );
        }
        if (!isPayee && !isCreator) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Only the receiver (" + settlement.getPayee().getName() + ") or group creator can accept this payment"
            );
        }

        if (settlement.getStatus() != SettlementStatus.PAID_UNVERIFIED) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Only PAID_UNVERIFIED settlements can be accepted"
            );
        }

        settlement.setStatus(SettlementStatus.SETTLED);
        settlement.setDisputeReason(null);
        settlement.setSettledAt(LocalDateTime.now());

        Settlement saved = settlementRepository.save(settlement);

        String amt = saved.getAmount().setScale(2, RoundingMode.HALF_UP).toPlainString();
        eventPublisher.publishEvent(new NotificationEvent(
                List.of(saved.getPayer().getId()),
                NotificationType.PAYMENT_ACCEPTED,
                "Payment Confirmed — " + saved.getGroup().getName(),
                saved.getPayee().getName() + " confirmed your ₹" + amt + " payment. You are settled!",
                saved.getGroup().getId()
        ));

        return SettlementResponse.from(saved);
    }

    @Transactional
    public SettlementResponse disputeSettlement(
            Long settlementId,
            DisputeSettlementRequest request,
            String currentUserEmail) {
        Settlement settlement = settlementRepository.findById(settlementId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Settlement not found"));

        boolean isPayer = settlement.getPayer().getEmail().equalsIgnoreCase(currentUserEmail);
        boolean isPayee = settlement.getPayee().getEmail().equalsIgnoreCase(currentUserEmail);
        boolean isCreator = settlement.getGroup().getCreatedBy().getEmail().equalsIgnoreCase(currentUserEmail);

        if (isPayer) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Payer cannot dispute their own settlement"
            );
        }
        if (!isPayee && !isCreator) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Only the receiver (" + settlement.getPayee().getName() + ") or group creator can dispute this payment"
            );
        }

        if (settlement.getStatus() != SettlementStatus.PAID_UNVERIFIED) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Only PAID_UNVERIFIED settlements can be disputed"
            );
        }

        settlement.setStatus(SettlementStatus.DISPUTED);
        settlement.setDisputeReason(request.reason().trim());

        Settlement saved = settlementRepository.save(settlement);

        String amt = saved.getAmount().setScale(2, RoundingMode.HALF_UP).toPlainString();
        eventPublisher.publishEvent(new NotificationEvent(
                List.of(saved.getPayer().getId()),
                NotificationType.PAYMENT_DISPUTED,
                "Payment Disputed — " + saved.getGroup().getName(),
                saved.getPayee().getName() + " disputed your ₹" + amt + " payment: \"" + saved.getDisputeReason() + "\". Please re-submit details.",
                saved.getGroup().getId()
        ));

        return SettlementResponse.from(saved);
    }

    @Transactional(readOnly = true)
    public List<SettlementResponse> getSettlementsByGroup(Long groupId) {
        if (!expenseGroupRepository.existsById(groupId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Group not found");
        }

        return settlementRepository.findByGroupIdOrderByCreatedAtDesc(groupId)
                .stream()
                .map(SettlementResponse::from)
                .toList();
    }

    @Transactional
    public void deleteSettlement(Long settlementId, String currentUserEmail) {
        Settlement settlement = settlementRepository.findById(settlementId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Settlement not found"));

        if (settlement.getStatus() != SettlementStatus.PENDING) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Only PENDING settlements can be cancelled"
            );
        }

        boolean isPayer = settlement.getPayer().getEmail().equalsIgnoreCase(currentUserEmail);
        boolean isPayee = settlement.getPayee().getEmail().equalsIgnoreCase(currentUserEmail);
        boolean isCreator = settlement.getGroup().getCreatedBy().getEmail().equalsIgnoreCase(currentUserEmail);
        if (!isPayer && !isPayee && !isCreator) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Only the payer, payee, or group creator can cancel this settlement"
            );
        }

        settlementRepository.delete(settlement);
    }

    private List<DebtSuggestionResponse> simplifyDebts(
            String groupName,
            Map<Long, User> memberMap,
            Map<Long, BigDecimal> netBalances) {

        record BalanceNode(Long userId, BigDecimal amount) {}

        PriorityQueue<BalanceNode> creditors = new PriorityQueue<>(
                (a, b) -> b.amount().compareTo(a.amount())
        );
        PriorityQueue<BalanceNode> debtors = new PriorityQueue<>(
                (a, b) -> b.amount().compareTo(a.amount())
        );

        for (Map.Entry<Long, BigDecimal> entry : netBalances.entrySet()) {
            BigDecimal bal = entry.getValue().setScale(2, RoundingMode.HALF_UP);
            if (bal.compareTo(EPSILON) >= 0) {
                creditors.add(new BalanceNode(entry.getKey(), bal));
            } else if (bal.negate().compareTo(EPSILON) >= 0) {
                debtors.add(new BalanceNode(entry.getKey(), bal.negate()));
            }
        }

        List<DebtSuggestionResponse> suggestions = new ArrayList<>();
        while (!creditors.isEmpty() && !debtors.isEmpty()) {
            BalanceNode creditor = creditors.poll();
            BalanceNode debtor = debtors.poll();

            BigDecimal transferAmount = creditor.amount().min(debtor.amount()).setScale(2, RoundingMode.HALF_UP);
            User payer = memberMap.get(debtor.userId());
            User payee = memberMap.get(creditor.userId());

            if (payer != null && payee != null) {
                suggestions.add(new DebtSuggestionResponse(
                        payer.getId(),
                        payer.getName(),
                        payee.getId(),
                        payee.getName(),
                        payee.getUpiId(),
                        transferAmount,
                        buildUpiDeepLink(payee, transferAmount, "Splitwise " + groupName)
                ));
            }

            BigDecimal remainingCredit = creditor.amount().subtract(transferAmount);
            BigDecimal remainingDebt = debtor.amount().subtract(transferAmount);

            if (remainingCredit.compareTo(EPSILON) >= 0) {
                creditors.add(new BalanceNode(creditor.userId(), remainingCredit));
            }
            if (remainingDebt.compareTo(EPSILON) >= 0) {
                debtors.add(new BalanceNode(debtor.userId(), remainingDebt));
            }
        }

        return suggestions;
    }

    private String buildUpiDeepLink(User payee, BigDecimal amount, String note) {
        String pa = payee.getUpiId() != null ? payee.getUpiId().trim() : "";
        String pn = URLEncoder.encode(payee.getName(), StandardCharsets.UTF_8).replace("+", "%20");
        String tn = URLEncoder.encode(note, StandardCharsets.UTF_8).replace("+", "%20");
        return "upi://pay?pa=" + pa + "&pn=" + pn + "&am=" + amount.toPlainString() + "&cu=INR&tn=" + tn;
    }
}
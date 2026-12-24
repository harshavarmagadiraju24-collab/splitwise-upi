package com.splitwise.backend.controller;

import com.splitwise.backend.dto.CreateSettlementRequest;
import com.splitwise.backend.dto.DisputeSettlementRequest;
import com.splitwise.backend.dto.GroupBalanceResponse;
import com.splitwise.backend.dto.SettlementResponse;
import com.splitwise.backend.dto.SubmitUtrRequest;
import com.splitwise.backend.service.SettlementService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/settlements")
@RequiredArgsConstructor
public class SettlementController {

    private final SettlementService settlementService;

    @GetMapping("/group/{groupId}/balances")
    public GroupBalanceResponse getGroupBalances(@PathVariable Long groupId) {
        return settlementService.getGroupBalances(groupId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public SettlementResponse initiateSettlement(
            @Valid @RequestBody CreateSettlementRequest request,
            Authentication authentication) {
        return settlementService.initiateSettlement(request, authentication.getName());
    }

    @PatchMapping("/{settlementId}/pay")
    public SettlementResponse submitUtr(
            @PathVariable Long settlementId,
            @Valid @RequestBody(required = false) SubmitUtrRequest request,
            Authentication authentication) {
        return settlementService.submitUtr(settlementId, request, authentication.getName());
    }

    @PatchMapping("/{settlementId}/confirm")
    public SettlementResponse confirmSettlement(
            @PathVariable Long settlementId,
            Authentication authentication) {
        return settlementService.confirmSettlement(settlementId, authentication.getName());
    }

    @PatchMapping("/{settlementId}/dispute")
    public SettlementResponse disputeSettlement(
            @PathVariable Long settlementId,
            @Valid @RequestBody DisputeSettlementRequest request,
            Authentication authentication) {
        return settlementService.disputeSettlement(settlementId, request, authentication.getName());
    }

    @GetMapping("/group/{groupId}")
    public List<SettlementResponse> getSettlementsByGroup(@PathVariable Long groupId) {
        return settlementService.getSettlementsByGroup(groupId);
    }

    @DeleteMapping("/{settlementId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteSettlement(@PathVariable Long settlementId, Authentication authentication) {
        settlementService.deleteSettlement(settlementId, authentication.getName());
    }
}
package com.splitwise.backend.controller;

import com.splitwise.backend.dto.AddMemberRequest;
import com.splitwise.backend.dto.CreateGroupRequest;
import com.splitwise.backend.dto.GroupResponse;
import com.splitwise.backend.dto.UpdateGroupRequest;
import com.splitwise.backend.service.ExpenseGroupService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/groups")
@RequiredArgsConstructor
public class ExpenseGroupController {

    private final ExpenseGroupService expenseGroupService;

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public GroupResponse createGroup(@Valid @RequestBody CreateGroupRequest request) {
        return expenseGroupService.createGroup(request);
    }

    @PostMapping("/{groupId}/members")
    public GroupResponse addMember(
            @PathVariable Long groupId,
            @Valid @RequestBody AddMemberRequest request) {
        return expenseGroupService.addMember(groupId, request.userId());
    }

    @PostMapping("/join/{inviteCode}")
    public GroupResponse joinByInviteCode(
            @PathVariable String inviteCode,
            Authentication authentication) {
        return expenseGroupService.joinByInviteCode(inviteCode, authentication.getName());
    }

    @PostMapping("/{groupId}/invite-code/regenerate")
    public GroupResponse regenerateInviteCode(
            @PathVariable Long groupId,
            Authentication authentication) {
        return expenseGroupService.regenerateInviteCode(groupId, authentication.getName());
    }

    @GetMapping("/{groupId}")
    public GroupResponse getGroupById(@PathVariable Long groupId) {
        return expenseGroupService.getGroupById(groupId);
    }

    @GetMapping
    public List<GroupResponse> getGroups(Authentication authentication) {
        return expenseGroupService.getGroupsForUser(authentication.getName());
    }

    @PatchMapping("/{groupId}")
    public GroupResponse renameGroup(
            @PathVariable Long groupId,
            @Valid @RequestBody UpdateGroupRequest request,
            Authentication authentication) {
        return expenseGroupService.renameGroup(groupId, request, authentication.getName());
    }

    @DeleteMapping("/{groupId}/members/{userId}")
    public GroupResponse removeMember(
            @PathVariable Long groupId,
            @PathVariable Long userId,
            Authentication authentication) {
        return expenseGroupService.removeMember(groupId, userId, authentication.getName());
    }

    @DeleteMapping("/{groupId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteGroup(@PathVariable Long groupId, Authentication authentication) {
        expenseGroupService.deleteGroup(groupId, authentication.getName());
    }
}
package com.splitwise.backend.repository;

import com.splitwise.backend.entity.ExpenseGroup;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface ExpenseGroupRepository extends JpaRepository<ExpenseGroup, Long> {
    List<ExpenseGroup> findByMembers_Id(Long userId);
    Optional<ExpenseGroup> findByInviteCode(String inviteCode);
}
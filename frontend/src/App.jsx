import { useCallback, useEffect, useState } from 'react';
import {
  Wallet,
  LogOut,
  Plus,
  Users,
  UserPlus,
  Receipt,
  Scale,
  ListChecks,
  Edit3,
  Trash2,
  Check,
  X,
} from 'lucide-react';
import { useAuth } from './context/AuthContext';
import AuthPage from './components/AuthPage';
import CreateGroupModal from './components/CreateGroupModal';
import AddExpenseModal from './components/AddExpenseModal';
import ExpensesTab from './components/ExpensesTab';
import BalancesTab from './components/BalancesTab';
import ReceiptsTab from './components/ReceiptsTab';
import NotificationBell from './components/NotificationBell';
import {
  groupApi,
  userApi,
  expenseApi,
  settlementApi,
  receiptApi,
  notificationApi,
  extractErrorMessage,
} from './api/client';

export default function App() {
  const { user, loading, logout } = useAuth();
  const [groups, setGroups] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [activeTab, setActiveTab] = useState('expenses');

  const [expenses, setExpenses] = useState([]);
  const [balanceData, setBalanceData] = useState(null);
  const [settlements, setSettlements] = useState([]);
  const [receipts, setReceipts] = useState([]);

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expenseInitialReceipt, setExpenseInitialReceipt] = useState(null);
  const [expenseToEdit, setExpenseToEdit] = useState(null);

  const [renamingGroup, setRenamingGroup] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [memberToAdd, setMemberToAdd] = useState('');
  const [error, setError] = useState('');

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const summary = await notificationApi.getAll();
      setUnreadCount(summary.unreadCount || 0);
      setNotifications(summary.notifications || []);
    } catch {
      // Silently ignore background poll failures
    }
  }, [user]);

  const loadUserReceipts = useCallback(async () => {
    if (!user) return;
    try {
      const list = await receiptApi.getByUser(user.id);
      setReceipts(list);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }, [user]);

  const loadGroupDetails = useCallback(async (groupId) => {
    if (!groupId) return;
    try {
      setError('');
      const [expList, bal, settList] = await Promise.all([
        expenseApi.getByGroup(groupId),
        settlementApi.getBalances(groupId),
        settlementApi.getByGroup(groupId),
      ]);
      setExpenses(expList);
      setBalanceData(bal);
      setSettlements(settList);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    const init = async () => {
      try {
        setError('');
        const [groupList, userList, receiptList, notifSummary] = await Promise.all([
          groupApi.getAll(),
          userApi.getAll(),
          receiptApi.getByUser(user.id),
          notificationApi.getAll(),
        ]);
        setGroups(groupList);
        setAllUsers(userList);
        setReceipts(receiptList);
        setUnreadCount(notifSummary.unreadCount || 0);
        setNotifications(notifSummary.notifications || []);
        if (groupList.length > 0) {
          setSelectedGroupId((prev) => prev || groupList[0].id);
        }
      } catch (err) {
        setError(extractErrorMessage(err));
      }
    };
    init();
  }, [user]);

  // Poll notifications every 20 seconds while logged in
  useEffect(() => {
    if (!user) return;
    const timer = setInterval(loadNotifications, 20000);
    return () => clearInterval(timer);
  }, [user, loadNotifications]);

  useEffect(() => {
    if (user && selectedGroupId) {
      setRenamingGroup(false);
      loadGroupDetails(selectedGroupId);
    }
  }, [user, selectedGroupId, loadGroupDetails]);

  if (loading) {
    return <div className="empty-state">Loading session...</div>;
  }

  if (!user) {
    return <AuthPage />;
  }

  const selectedGroup = groups.find((g) => g.id === selectedGroupId) || null;
  const isGroupCreator = selectedGroup?.createdBy?.id === user.id;
  const nonMembers = selectedGroup
    ? allUsers.filter((u) => !selectedGroup.members.some((m) => m.id === u.id))
    : [];

  const handleMarkNotificationRead = async (notificationId) => {
    try {
      await notificationApi.markAsRead(notificationId);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch {
      // Ignore
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    try {
      const summary = await notificationApi.markAllAsRead();
      setUnreadCount(summary.unreadCount || 0);
      setNotifications(summary.notifications || []);
    } catch {
      // Ignore
    }
  };

  const handleDeleteNotification = async (notificationId) => {
    try {
      const target = notifications.find((n) => n.id === notificationId);
      await notificationApi.delete(notificationId);
      setNotifications((prev) => prev.filter((n) => n.id !== notificationId));
      if (target && !target.read) {
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
    } catch {
      // Ignore
    }
  };

  const handleSelectNotification = async (notification) => {
    if (!notification.groupId) return;

    // Refresh groups in case user was just added to a new group
    let currentGroups = groups;
    if (!groups.some((g) => g.id === notification.groupId)) {
      try {
        currentGroups = await groupApi.getAll();
        setGroups(currentGroups);
      } catch {
        // Ignore
      }
    }

    if (currentGroups.some((g) => g.id === notification.groupId)) {
      setSelectedGroupId(notification.groupId);
      if (notification.type?.startsWith('PAYMENT_')) {
        setActiveTab('balances');
      } else if (notification.type?.startsWith('EXPENSE_')) {
        setActiveTab('expenses');
      }
      await loadGroupDetails(notification.groupId);
    }
  };

  const handleAddMember = async () => {
    if (!selectedGroup || !memberToAdd) return;
    try {
      setError('');
      const updated = await groupApi.addMember(selectedGroup.id, Number(memberToAdd));
      setGroups((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
      setMemberToAdd('');
      await loadGroupDetails(selectedGroup.id);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleRemoveMember = async (member) => {
    if (!selectedGroup) return;
    const confirmed = window.confirm(`Remove ${member.name} from "${selectedGroup.name}"?`);
    if (!confirmed) return;

    try {
      setError('');
      const updated = await groupApi.removeMember(selectedGroup.id, member.id);
      setGroups((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
      await loadGroupDetails(selectedGroup.id);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleSaveRename = async (e) => {
    e.preventDefault();
    if (!selectedGroup || !renameValue.trim()) return;
    try {
      setError('');
      const updated = await groupApi.rename(selectedGroup.id, renameValue.trim());
      setGroups((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
      setRenamingGroup(false);
      await loadGroupDetails(selectedGroup.id);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleDeleteGroup = async () => {
    if (!selectedGroup) return;
    const confirmed = window.confirm(
      `Permanently delete group "${selectedGroup.name}" along with all its expenses and settlements?`
    );
    if (!confirmed) return;

    try {
      setError('');
      await groupApi.delete(selectedGroup.id);
      const remaining = groups.filter((g) => g.id !== selectedGroup.id);
      setGroups(remaining);
      setSelectedGroupId(remaining.length > 0 ? remaining[0].id : null);
      if (remaining.length === 0) {
        setExpenses([]);
        setBalanceData(null);
        setSettlements([]);
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleOpenAddExpense = (receiptObj = null) => {
    setExpenseToEdit(null);
    setExpenseInitialReceipt(receiptObj);
    setShowExpenseModal(true);
  };

  const handleOpenEditExpense = (expenseObj) => {
    setExpenseInitialReceipt(null);
    setExpenseToEdit(expenseObj);
    setShowExpenseModal(true);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-header" style={{ marginBottom: 0 }}>
          <div className="brand-badge">
            <Wallet size={20} />
          </div>
          <div>
            <h3 style={{ lineHeight: 1.2 }}>Splitwise + UPI</h3>
            <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
              Shared Expenses &amp; Receipt Settlement Engine
            </span>
          </div>
        </div>

        <div className="user-pill">
          <NotificationBell
            unreadCount={unreadCount}
            notifications={notifications}
            onRefresh={loadNotifications}
            onMarkRead={handleMarkNotificationRead}
            onMarkAllRead={handleMarkAllNotificationsRead}
            onDelete={handleDeleteNotification}
            onSelectNotification={handleSelectNotification}
          />
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontWeight: 600 }}>{user.name}</div>
            {user.upiId && <span className="upi-tag">{user.upiId}</span>}
          </div>
          <button className="btn btn-secondary" onClick={logout}>
            <LogOut size={16} /> Logout
          </button>
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <div className="sidebar-header">
            <h4 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Users size={17} /> Groups ({groups.length})
            </h4>
            <button
              className="btn btn-primary"
              style={{ padding: '6px 10px', fontSize: '0.82rem' }}
              onClick={() => setShowCreateModal(true)}
            >
              <Plus size={15} /> New
            </button>
          </div>

          <div className="group-list">
            {groups.length === 0 && (
              <p style={{ color: 'var(--muted)', fontSize: '0.88rem' }}>
                No groups yet. Create one to start splitting!
              </p>
            )}
            {groups.map((group) => (
              <button
                key={group.id}
                className={`group-item ${group.id === selectedGroupId ? 'active' : ''}`}
                onClick={() => setSelectedGroupId(group.id)}
              >
                <div className="group-item-name">{group.name}</div>
                <div className="group-item-meta">
                  {group.members.length} members · Created by {group.createdBy?.name}
                </div>
              </button>
            ))}
          </div>
        </aside>

        <main className="main-panel">
          {error && <div className="alert-error">{error}</div>}

          {!selectedGroup ? (
            <div className="empty-state">
              Select or create a group on the left to manage expenses and UPI settlements.
            </div>
          ) : (
            <>
              <div className="group-header">
                <div style={{ flex: 1 }}>
                  {renamingGroup ? (
                    <form
                      onSubmit={handleSaveRename}
                      style={{ display: 'flex', gap: 8, alignItems: 'center', maxWidth: 360 }}
                    >
                      <input
                        type="text"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        autoFocus
                        required
                      />
                      <button type="submit" className="btn btn-primary btn-icon" title="Save name">
                        <Check size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-icon"
                        onClick={() => setRenamingGroup(false)}
                        title="Cancel"
                      >
                        <X size={15} />
                      </button>
                    </form>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <h2>{selectedGroup.name}</h2>
                      {isGroupCreator && (
                        <>
                          <button
                            className="btn btn-secondary btn-icon"
                            title="Rename group"
                            onClick={() => {
                              setRenameValue(selectedGroup.name);
                              setRenamingGroup(true);
                            }}
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            className="btn btn-danger btn-icon"
                            title="Delete group"
                            onClick={handleDeleteGroup}
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  <div className="member-chips">
                    {selectedGroup.members.map((m) => {
                      const isCreatorMember = m.id === selectedGroup.createdBy?.id;
                      const canRemove =
                        !isCreatorMember && (isGroupCreator || m.id === user.id);
                      return (
                        <span key={m.id} className="chip chip-with-action">
                          <span>
                            {m.name} {m.upiId ? `· ${m.upiId}` : ''}
                            {isCreatorMember ? ' (Admin)' : ''}
                          </span>
                          {canRemove && (
                            <button
                              type="button"
                              className="chip-remove-btn"
                              title={`Remove ${m.name}`}
                              onClick={() => handleRemoveMember(m)}
                            >
                              <X size={12} />
                            </button>
                          )}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {nonMembers.length > 0 && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <select
                      value={memberToAdd}
                      onChange={(e) => setMemberToAdd(e.target.value)}
                      style={{ width: 190 }}
                    >
                      <option value="">Add member...</option>
                      {nonMembers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                    <button
                      className="btn btn-secondary"
                      onClick={handleAddMember}
                      disabled={!memberToAdd}
                    >
                      <UserPlus size={15} /> Add
                    </button>
                  </div>
                )}
              </div>

              <div className="nav-tabs">
                <button
                  className={activeTab === 'expenses' ? 'active' : ''}
                  onClick={() => setActiveTab('expenses')}
                >
                  <ListChecks size={16} /> Expenses ({expenses.length})
                </button>
                <button
                  className={activeTab === 'balances' ? 'active' : ''}
                  onClick={() => setActiveTab('balances')}
                >
                  <Scale size={16} /> Balances &amp; UPI QR
                </button>
                <button
                  className={activeTab === 'receipts' ? 'active' : ''}
                  onClick={() => setActiveTab('receipts')}
                >
                  <Receipt size={16} /> Receipts OCR ({receipts.length})
                </button>
              </div>

              {activeTab === 'expenses' && (
                <ExpensesTab
                  expenses={expenses}
                  currentUser={user}
                  isGroupCreator={isGroupCreator}
                  onOpenAddExpense={() => handleOpenAddExpense(null)}
                  onEditExpense={handleOpenEditExpense}
                  onRefresh={() => loadGroupDetails(selectedGroup.id)}
                />
              )}

              {activeTab === 'balances' && (
                <BalancesTab
                  groupId={selectedGroup.id}
                  currentUser={user}
                  isGroupCreator={isGroupCreator}
                  balanceData={balanceData}
                  settlements={settlements}
                  onRefresh={() => loadGroupDetails(selectedGroup.id)}
                />
              )}

              {activeTab === 'receipts' && (
                <ReceiptsTab
                  currentUser={user}
                  receipts={receipts}
                  onReceiptsChanged={loadUserReceipts}
                  onUseReceiptForExpense={(r) => handleOpenAddExpense(r)}
                />
              )}
            </>
          )}
        </main>
      </div>

      {showCreateModal && (
        <CreateGroupModal
          currentUser={user}
          allUsers={allUsers}
          onClose={() => setShowCreateModal(false)}
          onCreated={(created) => {
            setGroups((prev) => [created, ...prev]);
            setSelectedGroupId(created.id);
            setShowCreateModal(false);
          }}
        />
      )}

      {showExpenseModal && selectedGroup && (
        <AddExpenseModal
          group={selectedGroup}
          currentUser={user}
          initialReceipt={expenseInitialReceipt}
          expenseToEdit={expenseToEdit}
          onClose={() => {
            setShowExpenseModal(false);
            setExpenseInitialReceipt(null);
            setExpenseToEdit(null);
          }}
          onSaved={async () => {
            setShowExpenseModal(false);
            setExpenseInitialReceipt(null);
            setExpenseToEdit(null);
            setActiveTab('expenses');
            await Promise.all([loadGroupDetails(selectedGroup.id), loadUserReceipts()]);
          }}
        />
      )}
    </div>
  );
}
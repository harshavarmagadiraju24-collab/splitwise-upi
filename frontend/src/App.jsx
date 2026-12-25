import { useCallback, useEffect, useState } from 'react';
import {
  Wallet,
  LogOut,
  Plus,
  Users,
  Receipt,
  Scale,
  ListChecks,
  Edit3,
  Trash2,
  Check,
  X,
  Link2,
  Share2,
  RefreshCw,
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
  expenseApi,
  settlementApi,
  receiptApi,
  notificationApi,
  extractErrorMessage,
} from './api/client';

function getInitialInviteCode() {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get('join')?.trim();
  if (fromUrl) {
    sessionStorage.setItem('pending_invite_code', fromUrl);
    return fromUrl;
  }
  return sessionStorage.getItem('pending_invite_code') || '';
}

export default function App() {
  const { user, loading, logout } = useAuth();
  const [groups, setGroups] = useState([]);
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
  const [pendingInviteCode, setPendingInviteCode] = useState(getInitialInviteCode);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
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
        let joinedGroup = null;

        if (pendingInviteCode) {
          try {
            joinedGroup = await groupApi.joinByInviteCode(pendingInviteCode);
            setStatusMessage(`Joined group "${joinedGroup.name}"!`);
            setTimeout(() => setStatusMessage(''), 5000);
          } catch (joinErr) {
            setError(extractErrorMessage(joinErr));
          } finally {
            sessionStorage.removeItem('pending_invite_code');
            setPendingInviteCode('');
            if (window.location.search.includes('join=')) {
              window.history.replaceState({}, document.title, window.location.pathname);
            }
          }
        }

        const [groupList, receiptList, notifSummary] = await Promise.all([
          groupApi.getAll(),
          receiptApi.getByUser(user.id),
          notificationApi.getAll(),
        ]);
        setGroups(groupList);
        setReceipts(receiptList);
        setUnreadCount(notifSummary.unreadCount || 0);
        setNotifications(notifSummary.notifications || []);

        if (joinedGroup) {
          setSelectedGroupId(joinedGroup.id);
        } else if (groupList.length > 0) {
          setSelectedGroupId((prev) => prev || groupList[0].id);
        }
      } catch (err) {
        setError(extractErrorMessage(err));
      }
    };
    init();
  }, [user, pendingInviteCode]);

  // Poll notifications every 60 seconds only while the tab is visible
  useEffect(() => {
    if (!user) return;

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadNotifications();
      }
    }, 60000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadNotifications();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [user, loadNotifications]);

  useEffect(() => {
    if (user && selectedGroupId) {
      setRenamingGroup(false);
      setCopiedInvite(false);
      loadGroupDetails(selectedGroupId);
    }
  }, [user, selectedGroupId, loadGroupDetails]);

  if (loading) {
    return <div className="empty-state">Loading session...</div>;
  }

  if (!user) {
    return <AuthPage pendingInviteCode={pendingInviteCode} />;
  }

  const selectedGroup = groups.find((g) => g.id === selectedGroupId) || null;
  const isGroupCreator = selectedGroup?.createdBy?.id === user.id;

  const getInviteUrl = (group) =>
    group?.inviteCode ? `${window.location.origin}/?join=${group.inviteCode}` : '';

  const handleCopyInviteLink = async () => {
    const url = getInviteUrl(selectedGroup);
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2500);
    } catch {
      window.prompt('Copy this invite link:', url);
    }
  };

  const handleShareWhatsApp = () => {
    const url = getInviteUrl(selectedGroup);
    if (!url || !selectedGroup) return;
    const text = `Join my Splitwise + UPI group "${selectedGroup.name}": ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const handleRegenerateInvite = async () => {
    if (!selectedGroup) return;
    const confirmed = window.confirm(
      'Generate a new invite link? The previous link will stop working immediately.'
    );
    if (!confirmed) return;

    try {
      setError('');
      const updated = await groupApi.regenerateInviteCode(selectedGroup.id);
      setGroups((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
      setCopiedInvite(false);
      setStatusMessage('New invite link generated.');
      setTimeout(() => setStatusMessage(''), 3500);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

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
      const summary = await notificationApi.markAllRead();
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
                No groups yet. Create one or open an invite link to start splitting!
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
          {statusMessage && (
            <div
              style={{
                padding: '10px 14px',
                marginBottom: 14,
                borderRadius: 8,
                background: '#ecfdf5',
                color: '#065f46',
                border: '1px solid #a7f3d0',
                fontSize: '0.9rem',
                fontWeight: 500,
              }}
            >
              {statusMessage}
            </div>
          )}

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

                {selectedGroup.inviteCode && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleCopyInviteLink}
                      title="Copy private group invite link"
                    >
                      {copiedInvite ? <Check size={15} /> : <Link2 size={15} />}
                      {copiedInvite ? 'Link Copied!' : 'Copy Invite Link'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleShareWhatsApp}
                      title="Share invite link on WhatsApp"
                    >
                      <Share2 size={15} /> WhatsApp
                    </button>
                    {isGroupCreator && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-icon"
                        onClick={handleRegenerateInvite}
                        title="Revoke old link & generate new invite link"
                      >
                        <RefreshCw size={15} />
                      </button>
                    )}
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
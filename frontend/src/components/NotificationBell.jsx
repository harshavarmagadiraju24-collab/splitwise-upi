import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCheck,
  Trash2,
  Users,
  Receipt,
  CheckCircle2,
  AlertTriangle,
  Clock,
  RefreshCw,
} from 'lucide-react';

function formatRelativeTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

function getTypeIcon(type) {
  switch (type) {
    case 'GROUP_ADDED':
      return <Users size={15} color="#0284c7" />;
    case 'EXPENSE_ADDED':
    case 'EXPENSE_UPDATED':
    case 'EXPENSE_DELETED':
      return <Receipt size={15} color="var(--primary-dark)" />;
    case 'PAYMENT_ACCEPTED':
      return <CheckCircle2 size={15} color="var(--primary)" />;
    case 'PAYMENT_DISPUTED':
      return <AlertTriangle size={15} color="var(--danger)" />;
    case 'PAYMENT_REMINDER':
      return <BellRing size={15} color="var(--warning)" />;
    case 'PAYMENT_MARKED_PAID':
    default:
      return <Clock size={15} color="var(--warning)" />;
  }
}

export default function NotificationBell({
  unreadCount,
  notifications,
  onRefresh,
  onMarkRead,
  onMarkAllRead,
  onDelete,
  onSelectNotification,
}) {
  const [open, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      onRefresh();
    }
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleItemClick = async (notification) => {
    if (!notification.read) {
      await onMarkRead(notification.id);
    }
    setOpen(false);
    onSelectNotification(notification);
  };

  return (
    <div className="notif-wrapper" ref={containerRef}>
      <button
        type="button"
        className="btn btn-secondary notif-bell-btn"
        onClick={handleToggle}
        title="Notifications"
      >
        <Bell size={17} />
        {unreadCount > 0 && (
          <span className="notif-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>
        )}
      </button>

      {open && (
        <div className="notif-dropdown">
          <div className="notif-header">
            <strong>Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}</strong>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button
                type="button"
                className="btn-link"
                onClick={handleManualRefresh}
                disabled={refreshing}
                title="Refresh notifications"
              >
                <RefreshCw size={13} />
              </button>
              {unreadCount > 0 && (
                <button type="button" className="btn-link" onClick={onMarkAllRead}>
                  <CheckCheck size={14} /> Mark all read
                </button>
              )}
            </div>
          </div>

          <div className="notif-list">
            {notifications.length === 0 ? (
              <div className="notif-empty">
                No notifications yet. Activity from your groups and UPI settlements will appear here.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`notif-item ${n.read ? '' : 'unread'}`}
                  onClick={() => handleItemClick(n)}
                >
                  <div className="notif-icon">{getTypeIcon(n.type)}</div>
                  <div className="notif-content">
                    <div className="notif-title-row">
                      <span className="notif-title">{n.title}</span>
                      {!n.read && <span className="notif-dot" />}
                    </div>
                    <p className="notif-message">{n.message}</p>
                    <span className="notif-time">{formatRelativeTime(n.createdAt)}</span>
                  </div>
                  <button
                    type="button"
                    className="notif-delete-btn"
                    title="Delete notification"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(n.id);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
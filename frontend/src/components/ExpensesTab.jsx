import { useState } from 'react';
import {
  Plus,
  Receipt,
  Eye,
  X,
  Edit3,
  Trash2,
  Utensils,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { expenseApi, receiptApi, extractErrorMessage } from '../api/client';

export default function ExpensesTab({
  expenses,
  currentUser,
  isGroupCreator,
  onOpenAddExpense,
  onEditExpense,
  onRefresh,
}) {
  const [previewUrl, setPreviewUrl] = useState(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [expandedIds, setExpandedIds] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  const toggleItems = (expenseId) => {
    setExpandedIds((prev) => ({ ...prev, [expenseId]: !prev[expenseId] }));
  };

  const handleViewReceipt = async (receiptId, description) => {
    try {
      setError('');
      const url = await receiptApi.fetchFileBlobUrl(receiptId);
      setPreviewUrl(url);
      setPreviewTitle(`Receipt #${receiptId} — ${description}`);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleDelete = async (exp) => {
    const confirmed = window.confirm(
      `Delete expense "${exp.description}" (₹${Number(exp.totalAmount).toFixed(2)})? Group balances will recalculate automatically.`
    );
    if (!confirmed) return;

    setError('');
    setBusyId(exp.id);
    try {
      await expenseApi.delete(exp.id);
      await onRefresh();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  };

  return (
    <div>
      <div className="section-toolbar">
        <div>
          <h3>Group Expenses ({expenses.length})</h3>
          <p className="muted-sm">All shared bills split across members</p>
        </div>
        <button className="btn btn-primary" onClick={onOpenAddExpense}>
          <Plus size={16} /> Add Expense
        </button>
      </div>

      {error && <div className="alert-error">{error}</div>}

      {expenses.length === 0 ? (
        <div className="empty-state">
          No expenses recorded yet. Click <strong>Add Expense</strong> to log your first bill.
        </div>
      ) : (
        <div className="stack">
          {expenses.map((exp) => {
            const canModify = isGroupCreator || exp.paidBy?.id === currentUser.id;
            const hasItems = exp.items && exp.items.length > 0;
            const isExpanded = Boolean(expandedIds[exp.id]);

            return (
              <div key={exp.id} className="card">
                <div className="expense-top">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '1.02rem' }}>{exp.description}</strong>
                      <span
                        className={`badge ${
                          exp.splitType === 'ITEMIZED' ? 'badge-green' : 'badge-slate'
                        }`}
                      >
                        {exp.splitType}
                      </span>
                      {exp.receiptId && (
                        <button
                          className="btn-link"
                          onClick={() => handleViewReceipt(exp.receiptId, exp.description)}
                        >
                          <Eye size={14} /> Receipt #{exp.receiptId}
                        </button>
                      )}
                      {hasItems && (
                        <button
                          className="btn-link"
                          onClick={() => toggleItems(exp.id)}
                        >
                          <Utensils size={13} /> {exp.items.length} items{' '}
                          {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                      )}
                    </div>
                    <div className="muted-sm" style={{ marginTop: 3 }}>
                      Paid by <strong>{exp.paidBy?.name}</strong> on {exp.expenseDate || '—'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div className="amount-highlight">
                      ₹{Number(exp.totalAmount).toFixed(2)}
                    </div>
                    {canModify && (
                      <>
                        <button
                          className="btn btn-secondary btn-icon"
                          title="Edit expense"
                          onClick={() => onEditExpense(exp)}
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          className="btn btn-danger btn-icon"
                          title="Delete expense"
                          disabled={busyId === exp.id}
                          onClick={() => handleDelete(exp)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {hasItems && isExpanded && (
                  <div className="expense-items-panel">
                    {exp.items.map((item) => (
                      <div key={item.id} className="expense-item-line">
                        <div>
                          <strong>{item.itemName}</strong>
                          {item.quantity > 1 && (
                            <span className="muted-sm"> ×{item.quantity}</span>
                          )}
                          <div className="muted-sm" style={{ fontSize: '0.78rem' }}>
                            Shared by:{' '}
                            {(item.assignedUsers || []).map((u) => u.name).join(', ') || '—'}
                          </div>
                        </div>
                        <strong>₹{Number(item.amount).toFixed(2)}</strong>
                      </div>
                    ))}
                    {(Number(exp.taxAmount) > 0 || Number(exp.discountAmount) > 0) && (
                      <div className="expense-item-meta">
                        {Number(exp.taxAmount) > 0 && (
                          <span>Tax/Charges (pro-rata): +₹{Number(exp.taxAmount).toFixed(2)}</span>
                        )}
                        {Number(exp.discountAmount) > 0 && (
                          <span>Discount (pro-rata): -₹{Number(exp.discountAmount).toFixed(2)}</span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="split-chips">
                  {exp.splits?.map((s) => (
                    <span key={s.userId} className="chip">
                      {s.userName}: <strong>₹{Number(s.owedAmount).toFixed(2)}</strong>
                      {s.percentage != null ? ` (${Number(s.percentage)}%)` : ''}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {previewUrl && (
        <div className="modal-backdrop" onClick={closePreview}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h4 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Receipt size={16} /> {previewTitle}
              </h4>
              <button className="btn btn-secondary" onClick={closePreview} style={{ padding: '6px' }}>
                <X size={16} />
              </button>
            </div>
            <img
              src={previewUrl}
              alt={previewTitle}
              style={{ width: '100%', borderRadius: 8, border: '1px solid var(--border)' }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
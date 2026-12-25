import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  QrCode,
  ArrowRight,
  CheckCircle2,
  Copy,
  Check,
  X,
  ExternalLink,
  Trash2,
  AlertTriangle,
  Banknote,
  Smartphone,
  Clock,
  RotateCcw,
  BellRing,
  Share2,
} from 'lucide-react';
import { settlementApi, notificationApi, extractErrorMessage } from '../api/client';

const QUICK_DISPUTE_REASONS = [
  'Money not credited to my bank/UPI yet',
  'UTR reference does not match my statement',
  'Received amount is less than expected',
];

export default function BalancesTab({
  groupId,
  groupName = 'Group',
  currentUser,
  isGroupCreator,
  balanceData,
  settlements,
  onRefresh,
}) {
  const [activeSettlement, setActiveSettlement] = useState(null);
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [utrInput, setUtrInput] = useState('');
  const [noteInput, setNoteInput] = useState('');

  const [disputeTarget, setDisputeTarget] = useState(null);
  const [disputeReason, setDisputeReason] = useState('');

  const [copied, setCopied] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [remindedKeys, setRemindedKeys] = useState({});
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const openPaymentModal = (settlement) => {
    setActiveSettlement(settlement);
    setPaymentMode(settlement.paymentMode || 'UPI');
    setUtrInput(settlement.utrReference || '');
    setNoteInput(settlement.paymentNote || '');
  };

  const handleOpenForSuggestion = async (debt) => {
    setError('');
    setSuccess('');

    const existing = settlements.find(
      (s) =>
        (s.status === 'PENDING' || s.status === 'DISPUTED') &&
        s.payer?.id === debt.payerId &&
        s.payee?.id === debt.payeeId &&
        Math.abs(Number(s.amount) - Number(debt.amount)) < 0.01
    );

    if (existing) {
      openPaymentModal(existing);
      return;
    }

    setBusyId(`${debt.payerId}-${debt.payeeId}`);
    try {
      const created = await settlementApi.create({
        groupId,
        payerId: debt.payerId,
        payeeId: debt.payeeId,
        amount: Number(debt.amount),
      });
      await onRefresh();
      openPaymentModal(created);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleSendReminder = async (payerId, payerName, amount, key) => {
    setError('');
    setSuccess('');
    setBusyId(`remind-${key}`);
    try {
      await notificationApi.sendReminder({
        groupId,
        payerId,
        amount: Number(amount),
      });
      setRemindedKeys((prev) => ({ ...prev, [key]: true }));
      setSuccess(`Payment reminder sent to ${payerName} for ₹${Number(amount).toFixed(2)}!`);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkPaid = async (e) => {
    e.preventDefault();
    if (!activeSettlement) return;

    setError('');
    setSuccess('');
    setBusyId(activeSettlement.id);
    try {
      await settlementApi.markPaid(activeSettlement.id, {
        paymentMode,
        utrReference: paymentMode === 'UPI' && utrInput.trim() ? utrInput.trim() : null,
        paymentNote: noteInput.trim() || null,
      });
      setSuccess(
        `Settlement #${activeSettlement.id} marked as paid (${paymentMode}). Waiting for ${activeSettlement.payee?.name} to confirm.`
      );
      setActiveSettlement(null);
      setUtrInput('');
      setNoteInput('');
      await onRefresh();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmSettlement = async (settlement) => {
    setError('');
    setSuccess('');
    setBusyId(settlement.id);
    try {
      await settlementApi.confirm(settlement.id);
      setSuccess(
        `Payment #${settlement.id} (₹${Number(settlement.amount).toFixed(2)}) accepted and marked SETTLED!`
      );
      await onRefresh();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitDispute = async (e) => {
    e.preventDefault();
    if (!disputeTarget || !disputeReason.trim()) return;

    setError('');
    setSuccess('');
    setBusyId(disputeTarget.id);
    try {
      await settlementApi.dispute(disputeTarget.id, disputeReason.trim());
      setSuccess(
        `Settlement #${disputeTarget.id} marked DISPUTED. ${disputeTarget.payer?.name} can now re-submit payment details.`
      );
      setDisputeTarget(null);
      setDisputeReason('');
      await onRefresh();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelSettlement = async (settlement) => {
    const confirmed = window.confirm(
      `Cancel pending Settlement #${settlement.id} (₹${Number(settlement.amount).toFixed(2)})?`
    );
    if (!confirmed) return;

    setError('');
    setSuccess('');
    setBusyId(settlement.id);
    try {
      await settlementApi.delete(settlement.id);
      setSuccess(`Pending Settlement #${settlement.id} cancelled.`);
      await onRefresh();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyLink = async (link) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  const statusBadge = (status) => {
    if (status === 'SETTLED') return 'badge-green';
    if (status === 'PAID_UNVERIFIED') return 'badge-amber';
    if (status === 'DISPUTED') return 'badge-red';
    return 'badge-slate';
  };

  const balances = balanceData?.balances || [];
  const simplifiedDebts = balanceData?.simplifiedDebts || [];
  const isModalPayer = activeSettlement?.payer?.id === currentUser.id;

  const buildWhatsAppSummary = () => {
    const lines = [`*${groupName} — Balance Summary*`, ''];
    if (simplifiedDebts.length === 0) {
      lines.push('Everyone is completely settled up! 🎉');
    } else {
      lines.push('*Pending Settlements:*');
      simplifiedDebts.forEach((d, idx) => {
        const upiPart = d.payeeUpiId ? ` (UPI: ${d.payeeUpiId})` : '';
        lines.push(
          `${idx + 1}. *${d.payerName}* → *${d.payeeName}*: ₹${Number(d.amount).toFixed(2)}${upiPart}`
        );
      });
    }
    lines.push('', `Pay & settle on Splitwise + UPI: ${window.location.origin}`);
    return lines.join('\n');
  };

  const handleCopySummary = async () => {
    const text = buildWhatsAppSummary();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2200);
    } catch {
      window.prompt('Copy WhatsApp summary:', text);
    }
  };

  const handleShareWhatsAppSummary = () => {
    const text = buildWhatsAppSummary();
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="stack">
      {error && <div className="alert-error">{error}</div>}
      {success && <div className="alert-success">{success}</div>}

      {/* Section 1: Member Net Balances */}
      <div>
        <h3 style={{ marginBottom: 10 }}>Member Net Balances</h3>
        <div className="balance-grid">
          {balances.map((b) => {
            const val = Number(b.netBalance);
            const cls = val > 0.009 ? 'pos' : val < -0.009 ? 'neg' : 'zero';
            return (
              <div key={b.userId} className="balance-card">
                <div style={{ fontWeight: 600 }}>
                  {b.userName} {b.userId === currentUser.id ? '(You)' : ''}
                </div>
                <div className="muted-sm">{b.upiId || 'No UPI ID set'}</div>
                <div className={`balance-amount ${cls}`}>
                  {val > 0.009
                    ? `+₹${val.toFixed(2)}`
                    : val < -0.009
                    ? `-₹${Math.abs(val).toFixed(2)}`
                    : '₹0.00'}
                </div>
                <div className="muted-sm">
                  {val > 0.009 ? 'Gets back' : val < -0.009 ? 'Owes group' : 'All settled'}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 2: Min-Cash-Flow Simplified Transfers */}
      <div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            marginBottom: 10,
          }}
        >
          <div>
            <h3 style={{ marginBottom: 4 }}>Suggested UPI Settlements (Min-Cash-Flow)</h3>
            <p className="muted-sm" style={{ margin: 0 }}>
              Minimum transfers required to clear all group debts
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleCopySummary}
              title="Copy formatted summary for WhatsApp"
            >
              {copiedSummary ? <Check size={15} /> : <Copy size={15} />}
              {copiedSummary ? 'Copied!' : 'Copy Summary'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleShareWhatsAppSummary}
              title="Share balance summary directly on WhatsApp"
            >
              <Share2 size={15} /> WhatsApp Summary
            </button>
          </div>
        </div>

        {simplifiedDebts.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', color: 'var(--primary-dark)' }}>
            Everyone in this group is completely settled up!
          </div>
        ) : (
          <div className="stack">
            {simplifiedDebts.map((debt, idx) => {
              const isDebtPayer = debt.payerId === currentUser.id;
              const isDebtPayee = debt.payeeId === currentUser.id;
              const remindKey = `debt-${debt.payerId}-${debt.payeeId}`;

              return (
                <div key={idx} className="card transfer-row">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                      <span>
                        {debt.payerName} {isDebtPayer ? '(You)' : ''}
                      </span>
                      <ArrowRight size={16} color="var(--muted)" />
                      <span>
                        {debt.payeeName} {isDebtPayee ? '(You)' : ''}
                      </span>
                    </div>
                    <div className="muted-sm">
                      Payee UPI: <strong>{debt.payeeUpiId || 'Not configured'}</strong>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className="amount-highlight" style={{ marginRight: 4 }}>
                      ₹{Number(debt.amount).toFixed(2)}
                    </span>

                    {isDebtPayer ? (
                      <button
                        className="btn btn-primary"
                        disabled={busyId === `${debt.payerId}-${debt.payeeId}`}
                        onClick={() => handleOpenForSuggestion(debt)}
                      >
                        <QrCode size={16} /> Pay &amp; Mark Paid
                      </button>
                    ) : isDebtPayee ? (
                      <>
                        <button
                          className="btn btn-secondary"
                          disabled={busyId === `remind-${remindKey}` || remindedKeys[remindKey]}
                          onClick={() =>
                            handleSendReminder(debt.payerId, debt.payerName, debt.amount, remindKey)
                          }
                        >
                          <BellRing size={15} />{' '}
                          {remindedKeys[remindKey] ? 'Reminded' : 'Remind'}
                        </button>
                        <button
                          className="btn btn-secondary"
                          disabled={busyId === `${debt.payerId}-${debt.payeeId}`}
                          onClick={() => handleOpenForSuggestion(debt)}
                        >
                          <QrCode size={15} /> Show My QR
                        </button>
                      </>
                    ) : (
                      <span className="badge badge-slate">Awaiting {debt.payerName}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 3: Settlement Lifecycle History */}
      <div>
        <h3 style={{ marginBottom: 10 }}>Settlement History ({settlements.length})</h3>
        {settlements.length === 0 ? (
          <div className="card muted-sm">No settlements initiated yet.</div>
        ) : (
          <div className="stack">
            {settlements.map((s) => {
              const isPayer = s.payer?.id === currentUser.id;
              const isPayee = s.payee?.id === currentUser.id;
              const canVerify = !isPayer && (isPayee || isGroupCreator);
              const canCancel = s.status === 'PENDING' && (isPayer || isPayee || isGroupCreator);
              const remindKey = `sett-${s.id}`;

              return (
                <div key={s.id} className="card">
                  <div className="transfer-row">
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong>
                          #{s.id}: {s.payer?.name} → {s.payee?.name}
                        </strong>
                        <span className={`badge ${statusBadge(s.status)}`}>{s.status}</span>
                        {s.paymentMode && (
                          <span className="badge badge-slate">{s.paymentMode}</span>
                        )}
                      </div>

                      <div className="muted-sm" style={{ marginTop: 4 }}>
                        Amount: <strong>₹{Number(s.amount).toFixed(2)}</strong>
                        {s.utrReference && (
                          <>
                            {' '}· UTR: <code>{s.utrReference}</code>
                          </>
                        )}
                        {s.paymentNote && <> · Note: &ldquo;{s.paymentNote}&rdquo;</>}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      {/* PENDING actions */}
                      {s.status === 'PENDING' && isPayer && (
                        <button className="btn btn-primary" onClick={() => openPaymentModal(s)}>
                          <QrCode size={15} /> Pay / Mark Paid
                        </button>
                      )}
                      {s.status === 'PENDING' && isPayee && (
                        <>
                          <button
                            className="btn btn-secondary"
                            disabled={busyId === `remind-${remindKey}` || remindedKeys[remindKey]}
                            onClick={() =>
                              handleSendReminder(s.payer.id, s.payer.name, s.amount, remindKey)
                            }
                          >
                            <BellRing size={14} />{' '}
                            {remindedKeys[remindKey] ? 'Reminded' : 'Remind'}
                          </button>
                          <button className="btn btn-secondary" onClick={() => openPaymentModal(s)}>
                            <QrCode size={15} /> Show QR
                          </button>
                        </>
                      )}
                      {s.status === 'PENDING' && !isPayer && !isPayee && (
                        <span className="status-hint">
                          <Clock size={14} /> Waiting for {s.payer?.name}
                        </span>
                      )}
                      {canCancel && (
                        <button
                          className="btn btn-danger btn-icon"
                          title="Cancel pending settlement"
                          disabled={busyId === s.id}
                          onClick={() => handleCancelSettlement(s)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}

                      {/* DISPUTED actions */}
                      {s.status === 'DISPUTED' && isPayer && (
                        <button className="btn btn-primary" onClick={() => openPaymentModal(s)}>
                          <RotateCcw size={15} /> Fix &amp; Re-submit
                        </button>
                      )}
                      {s.status === 'DISPUTED' && isPayee && (
                        <button
                          className="btn btn-secondary"
                          disabled={busyId === `remind-${remindKey}` || remindedKeys[remindKey]}
                          onClick={() =>
                            handleSendReminder(s.payer.id, s.payer.name, s.amount, remindKey)
                          }
                        >
                          <BellRing size={14} />{' '}
                          {remindedKeys[remindKey] ? 'Reminded' : 'Remind'}
                        </button>
                      )}
                      {s.status === 'DISPUTED' && !isPayer && !isPayee && (
                        <span className="status-hint" style={{ color: 'var(--danger)' }}>
                          <AlertTriangle size={14} /> Waiting for {s.payer?.name} to re-submit
                        </span>
                      )}

                      {/* PAID_UNVERIFIED actions */}
                      {s.status === 'PAID_UNVERIFIED' && canVerify && (
                        <>
                          <button
                            className="btn btn-primary"
                            disabled={busyId === s.id}
                            onClick={() => handleConfirmSettlement(s)}
                          >
                            <CheckCircle2 size={15} />{' '}
                            {isPayee ? 'Accept Payment' : 'Accept (Admin)'}
                          </button>
                          <button
                            className="btn btn-danger"
                            disabled={busyId === s.id}
                            onClick={() => {
                              setDisputeTarget(s);
                              setDisputeReason('');
                            }}
                          >
                            <AlertTriangle size={15} /> Dispute
                          </button>
                        </>
                      )}
                      {s.status === 'PAID_UNVERIFIED' && !canVerify && (
                        <span className="status-hint" style={{ color: 'var(--warning)' }}>
                          <Clock size={14} /> Awaiting confirmation from {s.payee?.name}
                        </span>
                      )}

                      {/* SETTLED */}
                      {s.status === 'SETTLED' && (
                        <span style={{ color: 'var(--primary-dark)', fontWeight: 600, fontSize: '0.88rem' }}>
                          Verified ✓
                        </span>
                      )}
                    </div>
                  </div>

                  {s.disputeReason && (
                    <div className="dispute-callout">
                      <AlertTriangle size={15} />
                      <span>
                        <strong>Dispute reason:</strong> {s.disputeReason}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal 1: Pay / Mark Paid (UPI QR or Cash + Optional UTR & Note) */}
      {activeSettlement && (
        <div className="modal-backdrop" onClick={() => setActiveSettlement(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{isModalPayer ? 'Pay & Mark as Paid' : 'Receive via UPI QR'}</h3>
              <button
                className="btn btn-secondary"
                onClick={() => setActiveSettlement(null)}
                style={{ padding: '6px' }}
              >
                <X size={16} />
              </button>
            </div>

            {activeSettlement.disputeReason && (
              <div className="alert-error" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong>Previously Disputed:</strong> {activeSettlement.disputeReason}
                </div>
              </div>
            )}

            {isModalPayer && (
              <div className="payment-mode-toggle">
                <button
                  type="button"
                  className={paymentMode === 'UPI' ? 'active' : ''}
                  onClick={() => setPaymentMode('UPI')}
                >
                  <Smartphone size={15} /> UPI Transfer
                </button>
                <button
                  type="button"
                  className={paymentMode === 'CASH' ? 'active' : ''}
                  onClick={() => setPaymentMode('CASH')}
                >
                  <Banknote size={15} /> Cash Paid
                </button>
              </div>
            )}

            {paymentMode === 'UPI' || !isModalPayer ? (
              <div className="qr-panel">
                <div className="muted-sm" style={{ marginBottom: 4 }}>
                  {activeSettlement.payer?.name} paying{' '}
                  <strong>{activeSettlement.payee?.name}</strong>
                </div>
                <div className="amount-highlight" style={{ fontSize: '1.6rem', marginBottom: 14 }}>
                  ₹{Number(activeSettlement.amount).toFixed(2)}
                </div>

                <div className="qr-frame">
                  <QRCodeSVG
                    value={activeSettlement.upiDeepLink || 'upi://pay'}
                    size={200}
                    level="M"
                    includeMargin
                  />
                </div>

                <div className="muted-sm" style={{ marginTop: 10 }}>
                  Scan with GPay, PhonePe, Paytm, or BHIM
                </div>

                <div className="upi-link-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => handleCopyLink(activeSettlement.upiDeepLink)}
                  >
                    {copied ? <Check size={15} /> : <Copy size={15} />}
                    {copied ? 'Copied!' : 'Copy UPI Link'}
                  </button>
                  <a
                    href={activeSettlement.upiDeepLink}
                    className="btn btn-secondary"
                    style={{ textDecoration: 'none' }}
                  >
                    <ExternalLink size={15} /> Open UPI App
                  </a>
                </div>
              </div>
            ) : (
              <div className="qr-panel">
                <Banknote size={34} color="var(--primary)" style={{ marginBottom: 6 }} />
                <div className="amount-highlight" style={{ fontSize: '1.5rem', marginBottom: 6 }}>
                  ₹{Number(activeSettlement.amount).toFixed(2)}
                </div>
                <p className="muted-sm">
                  Hand over cash to <strong>{activeSettlement.payee?.name}</strong>, then mark as
                  paid below so they can confirm receipt.
                </p>
              </div>
            )}

            {isModalPayer ? (
              <form onSubmit={handleMarkPaid} style={{ marginTop: 16 }}>
                {paymentMode === 'UPI' && (
                  <div className="form-group">
                    <label>UTR / Transaction Reference (optional)</label>
                    <input
                      type="text"
                      placeholder="Optional — 12-digit UTR e.g. 412345678901"
                      value={utrInput}
                      onChange={(e) => setUtrInput(e.target.value)}
                    />
                  </div>
                )}

                <div className="form-group">
                  <label>Payment Note (optional)</label>
                  <input
                    type="text"
                    placeholder={
                      paymentMode === 'UPI'
                        ? 'e.g. Paid via GPay'
                        : 'e.g. Gave cash at hostel gate'
                    }
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                  />
                </div>

                <button
                  type="submit"
                  className="btn btn-primary btn-full"
                  disabled={busyId === activeSettlement.id}
                >
                  {busyId === activeSettlement.id
                    ? 'Submitting...'
                    : activeSettlement.status === 'DISPUTED'
                    ? 'Re-submit as Paid'
                    : `Mark as Paid (${paymentMode})`}
                </button>
              </form>
            ) : (
              <div className="muted-sm" style={{ textAlign: 'center', marginTop: 14 }}>
                Only <strong>{activeSettlement.payer?.name}</strong> can mark this settlement as
                paid. Once they do, you&apos;ll see <strong>Accept Payment</strong> and{' '}
                <strong>Dispute</strong> buttons here.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal 2: Dispute Payment */}
      {disputeTarget && (
        <div className="modal-backdrop" onClick={() => setDisputeTarget(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Dispute Settlement #{disputeTarget.id}</h3>
              <button
                className="btn btn-secondary"
                onClick={() => setDisputeTarget(null)}
                style={{ padding: '6px' }}
              >
                <X size={16} />
              </button>
            </div>

            <p className="muted-sm" style={{ marginBottom: 12 }}>
              Let <strong>{disputeTarget.payer?.name}</strong> know why you couldn&apos;t verify
              this ₹{Number(disputeTarget.amount).toFixed(2)} payment. They will be able to correct
              the UTR or details and re-submit.
            </p>

            <div className="quick-reason-list">
              {QUICK_DISPUTE_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="quick-reason-chip"
                  onClick={() => setDisputeReason(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmitDispute}>
              <div className="form-group">
                <label>Dispute Reason</label>
                <input
                  type="text"
                  placeholder="Explain what went wrong..."
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  maxLength={255}
                  required
                  autoFocus
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setDisputeTarget(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-danger"
                  disabled={busyId === disputeTarget.id || !disputeReason.trim()}
                >
                  {busyId === disputeTarget.id ? 'Submitting...' : 'Mark as Disputed'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
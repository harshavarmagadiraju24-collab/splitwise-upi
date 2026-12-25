import { useMemo, useState } from 'react';
import { X, Upload, Sparkles, Plus, Minus, Trash2, Utensils, Split } from 'lucide-react';
import { expenseApi, receiptApi, extractErrorMessage } from '../api/client';

let nextLocalItemId = 1;
const createLocalId = () => `item-${nextLocalItemId++}`;

function makeBlankItem() {
  return {
    localId: createLocalId(),
    itemName: '',
    quantity: 1,
    amount: '',
    assignedUserIds: [],
    splitByQty: false,
    userQuantities: {},
  };
}

function buildInitialItems(expenseToEdit, initialReceipt) {
  if (expenseToEdit?.items?.length) {
    return expenseToEdit.items.map((item) => ({
      localId: createLocalId(),
      itemName: item.itemName || '',
      quantity: item.quantity || 1,
      amount: item.amount != null ? String(item.amount) : '',
      assignedUserIds: (item.assignedUsers || []).map((u) => u.id),
      splitByQty: false,
      userQuantities: {},
    }));
  }
  if (initialReceipt?.items?.length) {
    return initialReceipt.items.map((item) => ({
      localId: createLocalId(),
      itemName: item.name || '',
      quantity: item.quantity || 1,
      amount: item.amount != null ? String(item.amount) : '',
      assignedUserIds: [],
      splitByQty: false,
      userQuantities: {},
    }));
  }
  return [makeBlankItem()];
}

function getAssignedQtySum(userQuantities = {}) {
  return Object.values(userQuantities).reduce((sum, q) => sum + (Number(q) || 0), 0);
}

// Allocate amtPaise proportionally across [{ userId, qty }] with exact paise rounding
function allocatePaiseByQty(amtPaise, entries) {
  const totalQty = entries.reduce((sum, e) => sum + e.qty, 0);
  if (totalQty <= 0 || amtPaise <= 0) return [];

  let allocated = 0;
  return entries.map((entry, idx) => {
    if (idx === entries.length - 1) {
      return { ...entry, paise: amtPaise - allocated };
    }
    const share = Math.round((amtPaise * entry.qty) / totalQty);
    allocated += share;
    return { ...entry, paise: share };
  });
}

export default function AddExpenseModal({
  group,
  currentUser,
  initialReceipt = null,
  expenseToEdit = null,
  onClose,
  onSaved,
}) {
  const isEditing = Boolean(expenseToEdit);
  const receiptHasItems = Boolean(initialReceipt?.items?.length);

  const [description, setDescription] = useState(
    expenseToEdit?.description || initialReceipt?.merchantName || ''
  );
  const [totalAmount, setTotalAmount] = useState(
    expenseToEdit?.totalAmount != null
      ? String(expenseToEdit.totalAmount)
      : initialReceipt?.extractedTotal != null
      ? String(initialReceipt.extractedTotal)
      : ''
  );
  const [paidByUserId, setPaidByUserId] = useState(
    expenseToEdit?.paidBy?.id ||
      (group.members.some((m) => m.id === currentUser.id)
        ? currentUser.id
        : group.members[0]?.id || '')
  );
  const [splitType, setSplitType] = useState(
    expenseToEdit?.splitType || (receiptHasItems ? 'ITEMIZED' : 'EQUAL')
  );
  const [expenseDate, setExpenseDate] = useState(
    expenseToEdit?.expenseDate || new Date().toISOString().slice(0, 10)
  );
  const [selectedIds, setSelectedIds] = useState(
    expenseToEdit?.splits?.length
      ? expenseToEdit.splits.map((s) => s.userId)
      : group.members.map((m) => m.id)
  );
  const [exactValues, setExactValues] = useState(() => {
    if (!expenseToEdit?.splits) return {};
    return Object.fromEntries(
      expenseToEdit.splits.map((s) => [s.userId, s.owedAmount != null ? String(s.owedAmount) : ''])
    );
  });
  const [percentValues, setPercentValues] = useState(() => {
    if (!expenseToEdit?.splits) return {};
    return Object.fromEntries(
      expenseToEdit.splits.map((s) => [s.userId, s.percentage != null ? String(s.percentage) : ''])
    );
  });

  // Itemized state
  const [items, setItems] = useState(() => buildInitialItems(expenseToEdit, initialReceipt));
  const [taxAmount, setTaxAmount] = useState(
    expenseToEdit?.taxAmount != null
      ? String(expenseToEdit.taxAmount)
      : initialReceipt?.extractedTax != null
      ? String(initialReceipt.extractedTax)
      : ''
  );
  const [discountAmount, setDiscountAmount] = useState(
    expenseToEdit?.discountAmount != null
      ? String(expenseToEdit.discountAmount)
      : initialReceipt?.extractedDiscount != null
      ? String(initialReceipt.extractedDiscount)
      : ''
  );

  const [receiptId, setReceiptId] = useState(
    expenseToEdit?.receiptId ?? initialReceipt?.id ?? null
  );
  const [receiptStatus, setReceiptStatus] = useState(initialReceipt?.ocrStatus || null);
  const [ocrHint, setOcrHint] = useState(
    receiptHasItems
      ? `Loaded ${initialReceipt.items.length} items from Receipt #${initialReceipt.id}. Tap who ate each dish below.`
      : ''
  );
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const toggleParticipant = (userId) => {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleSplitModeChange = (mode) => {
    setSplitType(mode);
    setError('');
    if (mode === 'ITEMIZED' && items.length === 0) {
      setItems([makeBlankItem()]);
    }
  };

  const handleReceiptUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setOcrHint('');
    setScanning(true);
    try {
      const uploaded = await receiptApi.upload(file, currentUser.id);
      setReceiptId(uploaded.id);
      setReceiptStatus(uploaded.ocrStatus);
      if (uploaded.merchantName) setDescription(uploaded.merchantName);
      if (uploaded.extractedTotal != null) setTotalAmount(String(uploaded.extractedTotal));

      if (uploaded.items && uploaded.items.length > 0) {
        setItems(
          uploaded.items.map((it) => ({
            localId: createLocalId(),
            itemName: it.name || '',
            quantity: it.quantity || 1,
            amount: it.amount != null ? String(it.amount) : '',
            assignedUserIds: [],
            splitByQty: false,
            userQuantities: {},
          }))
        );
        setTaxAmount(uploaded.extractedTax != null ? String(uploaded.extractedTax) : '');
        setDiscountAmount(
          uploaded.extractedDiscount != null ? String(uploaded.extractedDiscount) : ''
        );
        setSplitType('ITEMIZED');
        setOcrHint(
          `Detected ${uploaded.items.length} bill item${uploaded.items.length > 1 ? 's' : ''}! Tap member names under each dish to assign who ate what.`
        );
      } else {
        setOcrHint(
          'Extracted merchant & total. No individual line items detected — you can add items manually or split normally.'
        );
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setScanning(false);
      e.target.value = '';
    }
  };

  // Item row helpers
  const updateItemField = (localId, field, value) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.localId !== localId) return it;
        const updated = { ...it, [field]: value };
        if (field === 'quantity' && (Number(value) || 1) <= 1) {
          updated.splitByQty = false;
          updated.userQuantities = {};
        }
        return updated;
      })
    );
  };

  const toggleItemMember = (localId, userId) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.localId !== localId) return it;
        const exists = it.assignedUserIds.includes(userId);
        return {
          ...it,
          assignedUserIds: exists
            ? it.assignedUserIds.filter((id) => id !== userId)
            : [...it.assignedUserIds, userId],
        };
      })
    );
  };

  const toggleAllMembersForItem = (localId) => {
    const allIds = group.members.map((m) => m.id);
    setItems((prev) =>
      prev.map((it) => {
        if (it.localId !== localId) return it;
        const allSelected = it.assignedUserIds.length === allIds.length;
        return { ...it, assignedUserIds: allSelected ? [] : allIds };
      })
    );
  };

  // Toggle "By Qty" mode (- / + per person) for items with Qty > 1
  const toggleItemSplitByQty = (localId) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.localId !== localId) return it;
        const nextMode = !it.splitByQty;
        return {
          ...it,
          splitByQty: nextMode,
          userQuantities: {},
        };
      })
    );
  };

  // Increment or decrement a member's quantity for an item in "By Qty" mode
  const adjustUserItemQty = (localId, userId, delta) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.localId !== localId) return it;
        const maxQty = Math.max(1, Number(it.quantity) || 1);
        const currentQty = Number(it.userQuantities?.[userId]) || 0;
        const currentTotal = getAssignedQtySum(it.userQuantities);

        const nextQty = currentQty + delta;
        if (nextQty < 0) return it;
        if (delta > 0 && currentTotal >= maxQty) return it;

        const nextMap = { ...(it.userQuantities || {}) };
        if (nextQty === 0) {
          delete nextMap[userId];
        } else {
          nextMap[userId] = nextQty;
        }
        return { ...it, userQuantities: nextMap };
      })
    );
  };

  // Split a multi-quantity item (e.g. 2 Biryanis ₹560) into separate unit rows (#1 ₹280, #2 ₹280)
  const splitItemIntoUnits = (localId) => {
    setItems((prev) => {
      const index = prev.findIndex((it) => it.localId === localId);
      if (index === -1) return prev;
      const target = prev[index];
      const qty = Math.max(1, Math.min(20, Math.floor(Number(target.quantity) || 1)));
      if (qty <= 1) return prev;

      const amtPaise = Math.round((Number(target.amount) || 0) * 100);
      const basePaise = Math.floor(amtPaise / qty);
      const remPaise = amtPaise - basePaise * qty;
      const baseName = (target.itemName || 'Item').trim();

      const unitRows = Array.from({ length: qty }, (_, idx) => {
        const unitPaise = idx < remPaise ? basePaise + 1 : basePaise;
        return {
          localId: createLocalId(),
          itemName: `${baseName} #${idx + 1}`,
          quantity: 1,
          amount: amtPaise > 0 ? (unitPaise / 100).toFixed(2) : '',
          assignedUserIds: [],
          splitByQty: false,
          userQuantities: {},
        };
      });

      return [...prev.slice(0, index), ...unitRows, ...prev.slice(index + 1)];
    });
  };

  const removeItemRow = (localId) => {
    setItems((prev) => {
      const next = prev.filter((it) => it.localId !== localId);
      return next.length > 0 ? next : [makeBlankItem()];
    });
  };

  // Live pro-rata calculation matching ExpenseService.buildItemizedExpense
  const itemizedPreview = useMemo(() => {
    const userSubtotalsPaise = new Map();
    let itemsSubtotalPaise = 0;
    let unassignedCount = 0;

    for (const item of items) {
      const amtPaise = Math.round((Number(item.amount) || 0) * 100);
      if (amtPaise > 0) {
        itemsSubtotalPaise += amtPaise;
      }

      if (item.splitByQty) {
        const itemQty = Math.max(1, Number(item.quantity) || 1);
        const qtyEntries = Object.entries(item.userQuantities || {})
          .map(([uid, q]) => ({ userId: Number(uid), qty: Number(q) || 0 }))
          .filter((e) => e.qty > 0)
          .sort((a, b) => a.userId - b.userId);

        const assignedQty = qtyEntries.reduce((sum, e) => sum + e.qty, 0);
        if (assignedQty !== itemQty) {
          unassignedCount++;
          continue;
        }
        if (amtPaise <= 0) continue;

        const allocations = allocatePaiseByQty(amtPaise, qtyEntries);
        for (const alloc of allocations) {
          userSubtotalsPaise.set(
            alloc.userId,
            (userSubtotalsPaise.get(alloc.userId) || 0) + alloc.paise
          );
        }
      } else {
        if (item.assignedUserIds.length === 0) {
          unassignedCount++;
          continue;
        }
        if (amtPaise <= 0) continue;

        const sortedIds = [...item.assignedUserIds].sort((a, b) => a - b);
        const count = sortedIds.length;
        const base = Math.floor(amtPaise / count);
        const rem = amtPaise - base * count;

        sortedIds.forEach((uid, idx) => {
          const share = idx < rem ? base + 1 : base;
          userSubtotalsPaise.set(uid, (userSubtotalsPaise.get(uid) || 0) + share);
        });
      }
    }

    const taxPaise = Math.max(0, Math.round((Number(taxAmount) || 0) * 100));
    const discountPaise = Math.max(0, Math.round((Number(discountAmount) || 0) * 100));
    const computedTotalPaise = itemsSubtotalPaise + taxPaise - discountPaise;

    const assignedSubtotalPaise = Array.from(userSubtotalsPaise.values()).reduce(
      (acc, v) => acc + v,
      0
    );

    const perUserShares = [];
    if (assignedSubtotalPaise > 0 && computedTotalPaise > 0 && unassignedCount === 0) {
      const entries = Array.from(userSubtotalsPaise.entries()).sort((a, b) => a[1] - b[1]);
      let allocated = 0;
      const finalMap = new Map();

      entries.forEach(([uid, sub], idx) => {
        if (idx === entries.length - 1) {
          finalMap.set(uid, computedTotalPaise - allocated);
        } else {
          const share = Math.round((sub * computedTotalPaise) / assignedSubtotalPaise);
          allocated += share;
          finalMap.set(uid, share);
        }
      });

      for (const m of group.members) {
        if (finalMap.has(m.id)) {
          const subPaise = userSubtotalsPaise.get(m.id) || 0;
          const totalPaise = finalMap.get(m.id) || 0;
          perUserShares.push({
            userId: m.id,
            name: m.name,
            foodSubtotal: subPaise / 100,
            adjustment: (totalPaise - subPaise) / 100,
            finalAmount: totalPaise / 100,
          });
        }
      }
    }

    return {
      itemsSubtotal: itemsSubtotalPaise / 100,
      tax: taxPaise / 100,
      discount: discountPaise / 100,
      computedTotal: computedTotalPaise / 100,
      unassignedCount,
      perUserShares,
    };
  }, [items, taxAmount, discountAmount, group.members]);

  const totalNum = splitType === 'ITEMIZED' ? itemizedPreview.computedTotal : Number(totalAmount) || 0;
  const exactSum = selectedIds.reduce((sum, id) => sum + (Number(exactValues[id]) || 0), 0);
  const percentSum = selectedIds.reduce((sum, id) => sum + (Number(percentValues[id]) || 0), 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    let basePayload;

    if (splitType === 'ITEMIZED') {
      if (items.length === 0) {
        setError('Add at least one bill item.');
        return;
      }

      const payloadItems = [];

      for (let i = 0; i < items.length; i++) {
        const raw = items[i];
        const name = raw.itemName.trim();
        const qty = Math.max(1, Number(raw.quantity) || 1);
        const amt = Number(raw.amount) || 0;

        if (!name) {
          setError(`Enter a dish/item name for row #${i + 1}.`);
          return;
        }
        if (amt <= 0) {
          setError(`Enter a positive price for "${name}".`);
          return;
        }

        if (raw.splitByQty) {
          const qtyEntries = Object.entries(raw.userQuantities || {})
            .map(([uid, q]) => ({ userId: Number(uid), qty: Number(q) || 0 }))
            .filter((entry) => entry.qty > 0)
            .sort((a, b) => a.userId - b.userId);

          const assignedQty = qtyEntries.reduce((sum, entry) => sum + entry.qty, 0);
          if (assignedQty !== qty) {
            setError(
              `Assign all ${qty} units of "${name}" (currently ${assignedQty}/${qty} assigned).`
            );
            return;
          }

          const amtPaise = Math.round(amt * 100);
          const allocations = allocatePaiseByQty(amtPaise, qtyEntries);
          for (const alloc of allocations) {
            payloadItems.push({
              itemName: name,
              quantity: alloc.qty,
              amount: Number((alloc.paise / 100).toFixed(2)),
              assignedUserIds: [alloc.userId],
            });
          }
        } else {
          if (raw.assignedUserIds.length === 0) {
            setError(`Select at least one person who ate "${name}".`);
            return;
          }
          payloadItems.push({
            itemName: name,
            quantity: qty,
            amount: amt,
            assignedUserIds: raw.assignedUserIds,
          });
        }
      }

      if (itemizedPreview.computedTotal < 0.01) {
        setError('Grand total after discount must be at least ₹0.01.');
        return;
      }

      basePayload = {
        paidByUserId: Number(paidByUserId),
        description: description.trim(),
        totalAmount: Number(itemizedPreview.computedTotal.toFixed(2)),
        splitType: 'ITEMIZED',
        expenseDate,
        splits: null,
        receiptId: receiptId || null,
        taxAmount: Number((itemizedPreview.tax || 0).toFixed(2)),
        discountAmount: Number((itemizedPreview.discount || 0).toFixed(2)),
        items: payloadItems,
      };
    } else {
      if (selectedIds.length === 0) {
        setError('Select at least one participant.');
        return;
      }

      const splits = selectedIds.map((userId) => {
        if (splitType === 'EXACT') {
          return { userId, amount: Number(exactValues[userId] || 0), percentage: null };
        }
        if (splitType === 'PERCENTAGE') {
          return { userId, amount: null, percentage: Number(percentValues[userId] || 0) };
        }
        return { userId, amount: null, percentage: null };
      });

      basePayload = {
        paidByUserId: Number(paidByUserId),
        description: description.trim(),
        totalAmount: totalNum,
        splitType,
        expenseDate,
        splits,
        receiptId: receiptId || null,
        taxAmount: null,
        discountAmount: null,
        items: null,
      };
    }

    setSaving(true);
    try {
      const saved = isEditing
        ? await expenseApi.update(expenseToEdit.id, basePayload)
        : await expenseApi.create({ ...basePayload, groupId: group.id });

      onSaved(saved);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className={`modal-box ${splitType === 'ITEMIZED' ? 'modal-xl' : 'modal-wide'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3>
            {isEditing ? `Edit Expense #${expenseToEdit.id}` : `Add Expense — ${group.name}`}
          </h3>
          <button className="btn btn-secondary" onClick={onClose} style={{ padding: '6px' }}>
            <X size={16} />
          </button>
        </div>

        {error && <div className="alert-error">{error}</div>}

        <div className="ocr-box">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={16} color="var(--primary)" /> Receipt Scanner (Itemized OCR)
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                {receiptId
                  ? `Linked Receipt #${receiptId}${receiptStatus ? ` (${receiptStatus})` : ''}`
                  : 'Upload a bill image or .txt receipt to auto-extract dishes, tax & total'}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {receiptId && (
                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ padding: '7px 10px', fontSize: '0.82rem' }}
                  onClick={() => {
                    setReceiptId(null);
                    setReceiptStatus(null);
                    setOcrHint('');
                  }}
                >
                  <X size={14} /> Unlink
                </button>
              )}
              <label className="btn btn-secondary" style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}>
                <Upload size={15} /> {scanning ? 'Scanning...' : receiptId ? 'Replace' : 'Scan Receipt'}
                <input
                  type="file"
                  accept="image/*,.txt"
                  onChange={handleReceiptUpload}
                  disabled={scanning}
                  style={{ display: 'none' }}
                />
              </label>
            </div>
          </div>

          {ocrHint && (
            <div style={{ marginTop: 8, fontSize: '0.81rem', color: 'var(--primary-dark)', fontWeight: 500 }}>
              {ocrHint}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group">
              <label>Description / Merchant</label>
              <input
                type="text"
                placeholder="e.g. Baga Beach Cafe"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label>
                Total Amount (₹){' '}
                {splitType === 'ITEMIZED' && (
                  <span style={{ fontWeight: 400, color: 'var(--muted)' }}>(auto from items)</span>
                )}
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="800.00"
                value={
                  splitType === 'ITEMIZED'
                    ? itemizedPreview.computedTotal > 0
                      ? itemizedPreview.computedTotal.toFixed(2)
                      : ''
                    : totalAmount
                }
                onChange={(e) => setTotalAmount(e.target.value)}
                readOnly={splitType === 'ITEMIZED'}
                style={splitType === 'ITEMIZED' ? { background: 'var(--surface-alt)', fontWeight: 700 } : undefined}
                required
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Paid By</label>
              <select
                value={paidByUserId}
                onChange={(e) => setPaidByUserId(Number(e.target.value))}
                required
              >
                {group.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>Date</label>
              <input
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label>Split Mode</label>
            <div className="split-mode-row split-mode-4">
              {['EQUAL', 'EXACT', 'PERCENTAGE', 'ITEMIZED'].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`split-pill ${splitType === mode ? 'active' : ''}`}
                  onClick={() => handleSplitModeChange(mode)}
                >
                  {mode === 'ITEMIZED' ? 'BY ITEMS' : mode}
                </button>
              ))}
            </div>
          </div>

          {splitType === 'ITEMIZED' ? (
            <div className="itemized-section">
              <div className="itemized-header">
                <span style={{ fontWeight: 600, fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Utensils size={15} color="var(--primary)" /> Bill Items ({items.length})
                </span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '5px 10px', fontSize: '0.8rem' }}
                  onClick={() => setItems((prev) => [...prev, makeBlankItem()])}
                >
                  <Plus size={14} /> Add Item
                </button>
              </div>

              <div className="itemized-list">
                {items.map((item) => {
                  const itemQty = Math.max(1, Number(item.quantity) || 1);
                  const allSelected = item.assignedUserIds.length === group.members.length;
                  const amtNum = Number(item.amount) || 0;
                  const perPerson =
                    !item.splitByQty && item.assignedUserIds.length > 0 && amtNum > 0
                      ? amtNum / item.assignedUserIds.length
                      : null;
                  const assignedQty = getAssignedQtySum(item.userQuantities);
                  const unitPrice = itemQty > 0 && amtNum > 0 ? amtNum / itemQty : 0;

                  return (
                    <div key={item.localId} className="item-row-card">
                      <div className="item-inputs-row">
                        <input
                          type="text"
                          placeholder="Dish / item name (e.g. Paneer Tikka)"
                          value={item.itemName}
                          onChange={(e) => updateItemField(item.localId, 'itemName', e.target.value)}
                          required
                        />
                        <input
                          type="number"
                          min="1"
                          max="99"
                          title="Quantity"
                          value={item.quantity}
                          onChange={(e) => updateItemField(item.localId, 'quantity', e.target.value)}
                          style={{ width: 68 }}
                        />
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          placeholder="₹ Price"
                          value={item.amount}
                          onChange={(e) => updateItemField(item.localId, 'amount', e.target.value)}
                          style={{ width: 112 }}
                          required
                        />
                        <button
                          type="button"
                          className="btn btn-danger btn-icon"
                          title="Remove item"
                          onClick={() => removeItemRow(item.localId)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>

                      {itemQty > 1 && (
                        <div className="item-mode-actions">
                          <button
                            type="button"
                            className={`eater-chip ${item.splitByQty ? 'selected' : ''}`}
                            onClick={() => toggleItemSplitByQty(item.localId)}
                            title="Assign exact quantity per person (e.g. 2 naans + 4 naans)"
                          >
                            {item.splitByQty ? '✓ By Qty' : 'Assign by Qty'}
                          </button>

                          {!item.splitByQty && itemQty <= 20 && (
                            <button
                              type="button"
                              className="eater-chip"
                              onClick={() => splitItemIntoUnits(item.localId)}
                              title="Split into individual unit rows (e.g. Biryani #1 and Biryani #2)"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            >
                              <Split size={12} /> Split into {itemQty} units
                            </button>
                          )}

                          {unitPrice > 0 && (
                            <span className="muted-sm" style={{ fontSize: '0.75rem' }}>
                              (₹{unitPrice.toFixed(2)} / unit)
                            </span>
                          )}
                        </div>
                      )}

                      {item.splitByQty ? (
                        <div className="item-assign-bar">
                          {group.members.map((m) => {
                            const q = Number(item.userQuantities?.[m.id]) || 0;
                            return (
                              <div
                                key={m.id}
                                className={`qty-stepper-chip ${q > 0 ? 'active' : ''}`}
                              >
                                <span className="qty-stepper-name">{m.name}</span>
                                <button
                                  type="button"
                                  className="qty-stepper-btn"
                                  onClick={() => adjustUserItemQty(item.localId, m.id, -1)}
                                  disabled={q <= 0}
                                  aria-label={`Decrease quantity for ${m.name}`}
                                >
                                  <Minus size={11} />
                                </button>
                                <span className="qty-stepper-val">{q}</span>
                                <button
                                  type="button"
                                  className="qty-stepper-btn"
                                  onClick={() => adjustUserItemQty(item.localId, m.id, 1)}
                                  disabled={assignedQty >= itemQty}
                                  aria-label={`Increase quantity for ${m.name}`}
                                >
                                  <Plus size={11} />
                                </button>
                              </div>
                            );
                          })}

                          {assignedQty === itemQty ? (
                            <span className="item-share-tag">
                              ✓ {assignedQty}/{itemQty} assigned
                            </span>
                          ) : (
                            <span className="item-unassigned-tag">
                              {assignedQty}/{itemQty} assigned ({itemQty - assignedQty} left)
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="item-assign-bar">
                          <span className="muted-sm" style={{ marginRight: 2 }}>
                            Who ate this?
                          </span>
                          <button
                            type="button"
                            className={`eater-chip eater-chip-all ${allSelected ? 'selected' : ''}`}
                            onClick={() => toggleAllMembersForItem(item.localId)}
                          >
                            {allSelected ? 'Clear' : 'All'}
                          </button>
                          {group.members.map((m) => {
                            const active = item.assignedUserIds.includes(m.id);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                className={`eater-chip ${active ? 'selected' : ''}`}
                                onClick={() => toggleItemMember(item.localId, m.id)}
                              >
                                {m.name}
                              </button>
                            );
                          })}
                          {perPerson != null ? (
                            <span className="item-share-tag">₹{perPerson.toFixed(2)} ea</span>
                          ) : (
                            <span className="item-unassigned-tag">Pick eaters</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="form-row" style={{ marginTop: 12 }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Tax / GST / Service Charge (₹, split pro-rata)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={taxAmount}
                    onChange={(e) => setTaxAmount(e.target.value)}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Discount / Coupon (₹, split pro-rata)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(e.target.value)}
                  />
                </div>
              </div>

              <div className="itemized-summary-box">
                <div className="itemized-totals-line">
                  <span>Items: <strong>₹{itemizedPreview.itemsSubtotal.toFixed(2)}</strong></span>
                  {itemizedPreview.tax > 0 && (
                    <span>+ Tax: <strong>₹{itemizedPreview.tax.toFixed(2)}</strong></span>
                  )}
                  {itemizedPreview.discount > 0 && (
                    <span>- Discount: <strong>₹{itemizedPreview.discount.toFixed(2)}</strong></span>
                  )}
                  <span style={{ color: 'var(--primary-dark)', fontWeight: 700 }}>
                    Total: ₹{itemizedPreview.computedTotal.toFixed(2)}
                  </span>
                </div>

                {itemizedPreview.unassignedCount > 0 ? (
                  <div className="muted-sm" style={{ color: 'var(--warning)', marginTop: 6 }}>
                    Finish assigning {itemizedPreview.unassignedCount} remaining item
                    {itemizedPreview.unassignedCount > 1 ? 's' : ''} to preview exact shares.
                  </div>
                ) : itemizedPreview.perUserShares.length > 0 ? (
                  <div className="preview-shares-grid">
                    {itemizedPreview.perUserShares.map((s) => (
                      <div key={s.userId} className="preview-share-pill">
                        <span>{s.name}</span>
                        <strong>₹{s.finalAmount.toFixed(2)}</strong>
                        {Math.abs(s.adjustment) >= 0.01 && (
                          <span className="muted-sm" style={{ fontSize: '0.72rem' }}>
                            (₹{s.foodSubtotal.toFixed(2)}{' '}
                            {s.adjustment > 0 ? '+' : '-'}₹{Math.abs(s.adjustment).toFixed(2)} tax/disc)
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label style={{ marginBottom: 0 }}>Split Among Members</label>
                {splitType === 'EQUAL' && selectedIds.length > 0 && totalNum > 0 && (
                  <span className="badge badge-green">
                    ≈ ₹{(totalNum / selectedIds.length).toFixed(2)} / person
                  </span>
                )}
                {splitType === 'EXACT' && (
                  <span
                    className={`badge ${
                      Math.abs(exactSum - totalNum) < 0.01 ? 'badge-green' : 'badge-amber'
                    }`}
                  >
                    Sum: ₹{exactSum.toFixed(2)} / ₹{totalNum.toFixed(2)}
                  </span>
                )}
                {splitType === 'PERCENTAGE' && (
                  <span
                    className={`badge ${
                      Math.abs(percentSum - 100) < 0.01 ? 'badge-green' : 'badge-amber'
                    }`}
                  >
                    Total: {percentSum.toFixed(1)}% / 100%
                  </span>
                )}
              </div>

              <div className="checklist">
                {group.members.map((member) => {
                  const checked = selectedIds.includes(member.id);
                  return (
                    <div key={member.id} className="split-participant-row">
                      <label style={{ flex: 1 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleParticipant(member.id)}
                        />
                        <span>{member.name}</span>
                      </label>

                      {checked && splitType === 'EXACT' && (
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="₹ Amount"
                          value={exactValues[member.id] ?? ''}
                          onChange={(e) =>
                            setExactValues((prev) => ({ ...prev, [member.id]: e.target.value }))
                          }
                          style={{ width: 120, padding: '6px 8px' }}
                          required
                        />
                      )}

                      {checked && splitType === 'PERCENTAGE' && (
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          placeholder="%"
                          value={percentValues[member.id] ?? ''}
                          onChange={(e) =>
                            setPercentValues((prev) => ({ ...prev, [member.id]: e.target.value }))
                          }
                          style={{ width: 100, padding: '6px 8px' }}
                          required
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving || scanning}>
              {saving ? 'Saving...' : isEditing ? 'Update Expense' : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import { useState } from 'react';
import {
  Upload,
  RefreshCw,
  Eye,
  PlusCircle,
  Edit3,
  Trash2,
  X,
  Check,
  Utensils,
} from 'lucide-react';
import { receiptApi, extractErrorMessage } from '../api/client';

async function compressImageForOcr(file) {
  // Skip non-image files (like .txt) or already small images (< 450 KB)
  if (!file.type.startsWith('image/') || file.size < 450 * 1024) {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      const MAX_DIM = 1600;
      let { width, height } = img;
      if (width > MAX_DIM || height > MAX_DIM) {
        if (width >= height) {
          height = Math.round((height * MAX_DIM) / width);
          width = MAX_DIM;
        } else {
          width = Math.round((width * MAX_DIM) / height);
          height = MAX_DIM;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const cleanName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
          resolve(new File([blob], cleanName, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.85
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

export default function ReceiptsTab({
  currentUser,
  receipts,
  onReceiptsChanged,
  onUseReceiptForExpense,
}) {
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editMerchant, setEditMerchant] = useState('');
  const [editTotal, setEditTotal] = useState('');
  const [previewUrl, setPreviewUrl] = useState(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleUpload = async (e) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    setError('');
    setSuccess('');
    setUploading(true);
    try {
      const fileToUpload = await compressImageForOcr(rawFile);
      const uploaded = await receiptApi.upload(fileToUpload, currentUser.id);
      const itemCount = uploaded.items?.length || 0;
      setSuccess(
        `Receipt #${uploaded.id} scanned (${uploaded.ocrStatus}): ${
          uploaded.merchantName || 'Unknown merchant'
        } — ₹${uploaded.extractedTotal ?? '?'}${
          itemCount > 0 ? ` (${itemCount} items detected)` : ''
        }`
      );
      await onReceiptsChanged();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleReprocess = async (receiptId) => {
    setError('');
    setSuccess('');
    setBusyId(receiptId);
    try {
      const updated = await receiptApi.reprocessOcr(receiptId);
      const itemCount = updated.items?.length || 0;
      setSuccess(
        `Re-scanned Receipt #${receiptId}: ${updated.ocrStatus}${
          itemCount > 0 ? ` (${itemCount} items detected)` : ''
        }`
      );
      await onReceiptsChanged();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const startEdit = (r) => {
    setEditingId(r.id);
    setEditMerchant(r.merchantName || '');
    setEditTotal(r.extractedTotal != null ? String(r.extractedTotal) : '');
  };

  const handleSaveEdit = async (receiptId) => {
    setError('');
    setBusyId(receiptId);
    try {
      await receiptApi.updateMetadata(receiptId, {
        merchantName: editMerchant.trim(),
        extractedTotal: editTotal ? Number(editTotal) : null,
      });
      setEditingId(null);
      setSuccess(`Receipt #${receiptId} updated.`);
      await onReceiptsChanged();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (r) => {
    const confirmed = window.confirm(
      `Delete Receipt #${r.id} (${r.merchantName || 'Uploaded file'}) permanently?`
    );
    if (!confirmed) return;

    setError('');
    setSuccess('');
    setBusyId(r.id);
    try {
      await receiptApi.delete(r.id);
      setSuccess(`Receipt #${r.id} deleted.`);
      await onReceiptsChanged();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handlePreview = async (r) => {
    try {
      setError('');
      const url = await receiptApi.fetchFileBlobUrl(r.id);
      setPreviewUrl(url);
      setPreviewTitle(`Receipt #${r.id} — ${r.merchantName || 'Uploaded File'}`);
    } catch (err) {
      setError(extractErrorMessage(err));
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
          <h3>My Receipts &amp; Auto-OCR ({receipts.length})</h3>
          <p className="muted-sm">
            Upload bill images (or .txt bills) to extract items, tax &amp; total via Tesseract OCR
          </p>
        </div>

        <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
          <Upload size={16} /> {uploading ? 'Scanning Receipt...' : 'Upload Receipt'}
          <input
            type="file"
            accept="image/*,.txt"
            onChange={handleUpload}
            disabled={uploading}
            style={{ display: 'none' }}
          />
        </label>
      </div>

      {error && <div className="alert-error">{error}</div>}
      {success && <div className="alert-success">{success}</div>}

      {receipts.length === 0 ? (
        <div className="empty-state">
          No receipts uploaded yet. Upload a PNG/JPG bill to test automatic itemized OCR extraction!
        </div>
      ) : (
        <div className="stack">
          {receipts.map((r) => {
            const parsedItems = r.items || [];
            return (
              <div key={r.id} className="card">
                <div className="transfer-row">
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong>Receipt #{r.id}</strong>
                      <span
                        className={`badge ${
                          r.ocrStatus === 'COMPLETED'
                            ? 'badge-green'
                            : r.ocrStatus === 'FAILED'
                            ? 'badge-red'
                            : 'badge-amber'
                        }`}
                      >
                        OCR: {r.ocrStatus}
                      </span>
                      {parsedItems.length > 0 && (
                        <span className="badge badge-slate">
                          {parsedItems.length} items parsed
                        </span>
                      )}
                    </div>

                    {editingId === r.id ? (
                      <div className="form-row" style={{ marginTop: 10 }}>
                        <input
                          type="text"
                          placeholder="Merchant name"
                          value={editMerchant}
                          onChange={(e) => setEditMerchant(e.target.value)}
                        />
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Total ₹"
                          value={editTotal}
                          onChange={(e) => setEditTotal(e.target.value)}
                        />
                      </div>
                    ) : (
                      <div style={{ marginTop: 6 }}>
                        <div>
                          Merchant: <strong>{r.merchantName || 'Not detected'}</strong>
                        </div>
                        <div>
                          Extracted Total:{' '}
                          <strong>
                            {r.extractedTotal != null
                              ? `₹${Number(r.extractedTotal).toFixed(2)}`
                              : '—'}
                          </strong>
                          {r.extractedTax != null && Number(r.extractedTax) > 0 && (
                            <span className="muted-sm">
                              {' '}· Tax: ₹{Number(r.extractedTax).toFixed(2)}
                            </span>
                          )}
                          {r.extractedDiscount != null && Number(r.extractedDiscount) > 0 && (
                            <span className="muted-sm">
                              {' '}· Discount: -₹{Number(r.extractedDiscount).toFixed(2)}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    {editingId === r.id ? (
                      <>
                        <button
                          className="btn btn-primary"
                          disabled={busyId === r.id}
                          onClick={() => handleSaveEdit(r.id)}
                        >
                          <Check size={15} /> Save
                        </button>
                        <button className="btn btn-secondary" onClick={() => setEditingId(null)}>
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button className="btn btn-secondary" onClick={() => handlePreview(r)}>
                          <Eye size={15} /> View
                        </button>
                        <button
                          className="btn btn-secondary"
                          disabled={busyId === r.id}
                          onClick={() => handleReprocess(r.id)}
                        >
                          <RefreshCw size={15} /> Re-scan
                        </button>
                        <button className="btn btn-secondary" onClick={() => startEdit(r)}>
                          <Edit3 size={15} /> Edit
                        </button>
                        <button
                          className="btn btn-primary"
                          onClick={() => onUseReceiptForExpense(r)}
                        >
                          {parsedItems.length > 0 ? (
                            <>
                              <Utensils size={15} /> Split by Items
                            </>
                          ) : (
                            <>
                              <PlusCircle size={15} /> Split Bill
                            </>
                          )}
                        </button>
                        <button
                          className="btn btn-danger btn-icon"
                          title="Delete receipt"
                          disabled={busyId === r.id}
                          onClick={() => handleDelete(r)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {parsedItems.length > 0 && (
                  <div className="receipt-items-preview">
                    {parsedItems.map((it, idx) => (
                      <span key={idx} className="chip">
                        {it.name}
                        {it.quantity > 1 ? ` ×${it.quantity}` : ''}:{' '}
                        <strong>₹{Number(it.amount).toFixed(2)}</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {previewUrl && (
        <div className="modal-backdrop" onClick={closePreview}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h4>{previewTitle}</h4>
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
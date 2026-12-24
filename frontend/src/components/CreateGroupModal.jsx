import { useState } from 'react';
import { X } from 'lucide-react';
import { groupApi, extractErrorMessage } from '../api/client';

export default function CreateGroupModal({ currentUser, allUsers, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [selectedIds, setSelectedIds] = useState([currentUser.id]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const toggleUser = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const created = await groupApi.create({
        name: name.trim(),
        createdByUserId: currentUser.id,
        memberIds: selectedIds,
      });
      onCreated(created);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Create Expense Group</h3>
          <button className="btn btn-secondary" onClick={onClose} style={{ padding: '6px' }}>
            <X size={16} />
          </button>
        </div>

        {error && <div className="alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Group Name</label>
            <input
              type="text"
              placeholder="e.g. Weekend Trip, Hostel Mess"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label>Select Members</label>
            <div className="checklist">
              {allUsers.map((u) => (
                <label key={u.id}>
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(u.id)}
                    onChange={() => toggleUser(u.id)}
                  />
                  <span>
                    <strong>{u.name}</strong> ({u.email})
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Creating...' : 'Create Group'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
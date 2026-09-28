/**
 * src/components/AddInstantTaskModal.jsx
 *
 * Modal for creating an Instant Task from the TaskList page.
 * Instant tasks are standalone, team-member-assigned, not linked to any student.
 * Fields: name (required), description (optional), assignee (required),
 *         duration_days (default 1, min 1), priority (default red).
 * start_date and deadline_date are computed server-side.
 */
import { useState, useEffect } from 'react';
import { api } from '../api.js';

const PRIORITY_OPTIONS = [
  { value: 'red', label: 'High', color: 'text-urgency-red' },
  { value: 'yellow', label: 'Medium', color: 'text-urgency-yellow' },
  { value: 'green', label: 'Low', color: 'text-urgency-green' },
];

export default function AddInstantTaskModal({ isOpen, onClose, onSuccess, initialTask = null }) {
  const isEdit = Boolean(initialTask?.id);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [duration, setDuration] = useState(1);
  const [priority, setPriority] = useState('red');
  const [users, setUsers] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Fetch team members when modal opens
  useEffect(() => {
    if (isOpen) {
      api.get('/api/users')
        .then((res) => {
          if (res?.users) setUsers(res.users);
        })
        .catch(() => {});
    }
  }, [isOpen]);

  // Sync or reset form on open/close
  useEffect(() => {
    if (isOpen) {
      if (initialTask) {
        setName(initialTask.name || '');
        setDescription(initialTask.description || '');
        setAssigneeId(initialTask.assigned_user_id || '');
        setDuration(initialTask.duration_days || 1);
        setPriority(initialTask.priority || 'red');
      } else {
        setName('');
        setDescription('');
        setAssigneeId('');
        setDuration(1);
        setPriority('red');
      }
      setError('');
      setSubmitting(false);
    }
  }, [isOpen, initialTask]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isValid = Boolean(name.trim() && assigneeId && duration >= 1);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!isValid || submitting) return;

    setSubmitting(true);
    setError('');

    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        assigned_user_id: assigneeId,
        duration_days: Number(duration),
        priority,
      };

      let res;
      if (isEdit) {
        res = await api.patch(`/api/instant-tasks/${initialTask.id}`, payload);
      } else {
        res = await api.post('/api/instant-tasks', payload);
      }

      onClose();
      if (onSuccess) onSuccess(res);
    } catch (err) {
      setError(err.message || (isEdit ? 'Failed to update task' : 'Failed to add task'));
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass = 'w-full rounded-lg border border-outline-variant dark:border-zinc-700 bg-surface dark:bg-zinc-800 text-on-surface dark:text-zinc-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-secondary/40';
  const labelClass = 'block text-xs font-medium text-on-surface-variant dark:text-zinc-400 uppercase tracking-wide';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="bg-surface-container-lowest dark:bg-zinc-900 rounded-2xl shadow-xl w-full max-w-md p-5 border border-outline-variant dark:border-zinc-800">
        <h2 className="font-semibold text-base mb-4 text-on-surface dark:text-zinc-100">
          {isEdit ? 'Edit Instant Task' : 'Add Instant Task'}
        </h2>

        {error && (
          <div className="mb-4 p-2 text-xs text-urgency-red bg-urgency-red/10 border border-urgency-red/20 rounded-lg">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Name */}
          <div className="space-y-1">
            <label htmlFor="it-name" className={labelClass}>
              Task Name <span className="text-urgency-red">*</span>
            </label>
            <input
              id="it-name"
              autoFocus
              required
              type="text"
              placeholder="e.g. Send visa documents"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
          </div>

          {/* Description */}
          <div className="space-y-1">
            <label htmlFor="it-desc" className={labelClass}>Description</label>
            <textarea
              id="it-desc"
              rows={2}
              placeholder="Optional notes…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={inputClass + ' resize-none'}
            />
          </div>

          {/* Assignee */}
          <div className="space-y-1">
            <label htmlFor="it-assignee" className={labelClass}>
              Assignee <span className="text-urgency-red">*</span>
            </label>
            <select
              id="it-assignee"
              required
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className={inputClass}
            >
              <option value="">-- Select team member --</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          </div>

          {/* Duration */}
          <div className="space-y-1">
            <label htmlFor="it-duration" className={labelClass}>
              Duration (days)
            </label>
            <input
              id="it-duration"
              type="number"
              min={1}
              required
              value={duration}
              onChange={(e) => setDuration(Math.max(1, parseInt(e.target.value, 10) || 1))}
              className={inputClass}
            />
            <p className="text-[11px] text-on-surface-variant dark:text-zinc-500">
              Start date: today. Due date is calculated automatically.
            </p>
          </div>

          {/* Priority */}
          <div className="space-y-1">
            <span className={labelClass}>Priority</span>
            <div className="flex gap-2">
              {PRIORITY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPriority(opt.value)}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-lg border transition-colors
                    ${priority === opt.value
                      ? 'bg-secondary text-on-secondary border-secondary'
                      : 'border-outline-variant dark:border-zinc-700 text-on-surface-variant dark:text-zinc-400 hover:bg-surface-container dark:hover:bg-zinc-800'
                    }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-2 justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-sm text-on-surface-variant border border-outline-variant dark:border-zinc-700 rounded-lg hover:bg-surface-container dark:hover:bg-zinc-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isValid || submitting}
              className="px-3 py-1.5 text-sm bg-secondary text-on-secondary rounded-lg hover:bg-secondary/90 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? (isEdit ? 'Saving…' : 'Adding…') : (isEdit ? 'Save Changes' : 'Add Task')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

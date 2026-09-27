/**
 * src/components/EditStudentModal.jsx
 * Modal for editing a student's name (Admin only).
 * Performs real-time duplicate name detection across all other students.
 */
import { useState, useEffect } from 'react';
import { api } from '../api.js';

export default function EditStudentModal({ isOpen, onClose, student, onSuccess }) {
  const [name, setName] = useState('');
  const [existingStudents, setExistingStudents] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Sync current student's name and fetch existing students when modal opens
  useEffect(() => {
    if (isOpen && student) {
      setName(student.name || '');
      setError('');
      setSubmitting(false);

      api.get('/api/students')
        .then((res) => {
          if (res?.students) setExistingStudents(res.students);
        })
        .catch(() => {});
    }
  }, [isOpen, student]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !student) return null;

  const trimmedName = name.trim();
  const isDuplicate = Boolean(
    trimmedName &&
    existingStudents.some(
      (s) => s.id !== student.id && s.name?.trim().toLowerCase() === trimmedName.toLowerCase()
    )
  );
  const isUnchanged = trimmedName === (student.name || '').trim();
  const isValid = Boolean(trimmedName && !isDuplicate && !isUnchanged);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!isValid || submitting) return;

    setSubmitting(true);
    setError('');

    try {
      const res = await api.patch(`/api/students/${student.id}`, {
        name: trimmedName,
      });

      const updated = res?.student || { ...student, name: trimmedName };
      if (onSuccess) onSuccess(updated);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to update student name');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="bg-surface-container-lowest dark:bg-zinc-900 rounded-2xl shadow-xl w-full max-w-md p-5 border border-outline-variant dark:border-zinc-800">
        <h2 className="font-semibold text-base mb-4 text-on-surface dark:text-zinc-100">
          Edit Student Name
        </h2>

        {error && (
          <div className="mb-4 p-2 text-xs text-urgency-red bg-urgency-red/10 border border-urgency-red/20 rounded-lg">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label
              htmlFor="edit-student-full-name"
              className="block text-xs font-medium text-on-surface-variant dark:text-zinc-400 uppercase tracking-wide"
            >
              Full Name <span className="text-urgency-red">*</span>
            </label>
            <input
              id="edit-student-full-name"
              autoFocus
              required
              type="text"
              placeholder="e.g. John Doe"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`w-full rounded-lg border bg-surface dark:bg-zinc-800 text-on-surface dark:text-zinc-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
                isDuplicate
                  ? 'border-urgency-yellow dark:border-yellow-500 focus:ring-urgency-yellow/40'
                  : 'border-outline-variant dark:border-zinc-700 focus:ring-secondary/40'
              }`}
            />
            {isDuplicate && (
              <p className="text-xs text-urgency-yellow dark:text-yellow-400 flex items-center gap-1 mt-1">
                <span className="material-symbols-outlined text-[14px]">warning</span>
                A student with this name already exists. Student names must be unique.
              </p>
            )}
          </div>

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
              {submitting ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

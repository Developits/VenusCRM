/**
 * src/components/AddStudentModal.jsx
 * Unified Add Student Modal (single-step).
 * Shared by Dashboard and Students pages (Requirement R1).
 *
 * Collects:
 * - Full name (required)
 * - Academic Year (number, required, default = current year)
 * - Workflow Template (dropdown of existing templates + "Custom template…")
 * - Template Name (animated slide-in when "Custom template" selected)
 */
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';

export default function AddStudentModal({ isOpen, onClose, onSuccess, from = '/' }) {
  const navigate = useNavigate();
  const currentYear = new Date().getFullYear();

  const [name, setName] = useState('');
  const [academicYear, setAcademicYear] = useState(currentYear);
  const [templateId, setTemplateId] = useState('');
  const [customTemplateName, setCustomTemplateName] = useState('');
  const [templates, setTemplates] = useState([]);
  const [existingStudents, setExistingStudents] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Fetch templates and existing students when modal is opened
  useEffect(() => {
    if (isOpen) {
      api.get('/api/templates')
        .then((res) => {
          if (res?.templates) setTemplates(res.templates);
        })
        .catch(() => {});
      api.get('/api/students')
        .then((res) => {
          if (res?.students) setExistingStudents(res.students);
        })
        .catch(() => {});
    }
  }, [isOpen]);

  // Reset form when modal closes/opens
  useEffect(() => {
    if (!isOpen) {
      setName('');
      setAcademicYear(currentYear);
      setTemplateId('');
      setCustomTemplateName('');
      setError('');
      setSubmitting(false);
    }
  }, [isOpen, currentYear]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isCustom = templateId === '__custom__';
  const hasValidYear = academicYear !== '' && !isNaN(Number(academicYear));
  const trimmedName = name.trim();
  const isDuplicate = Boolean(
    trimmedName &&
    existingStudents.some((s) => s.name?.trim().toLowerCase() === trimmedName.toLowerCase())
  );
  const isValid = Boolean(
    trimmedName &&
    !isDuplicate &&
    hasValidYear &&
    templateId &&
    (!isCustom || customTemplateName.trim())
  );

  async function handleSubmit(e) {
    e.preventDefault();
    if (!isValid || submitting) return;

    setSubmitting(true);
    setError('');

    const yearInt = parseInt(academicYear, 10) || currentYear;

    try {
      if (isCustom) {
        // 1. Create student without template
        const studentRes = await api.post('/api/students', {
          name: name.trim(),
          academic_year: yearInt,
        });

        const createdStudent = studentRes?.student;
        if (!createdStudent) throw new Error('Failed to create student');

        // 2. Create custom template and connect to student
        await api.post(`/api/students/${createdStudent.id}/create-custom-template`, {
          name: customTemplateName.trim(),
          tasks: [],
          academic_year: yearInt,
        });

        onClose();
        if (onSuccess) {
          onSuccess(studentRes, true);
        } else {
          navigate(`/students/${createdStudent.id}`, {
            state: { from, openEdit: true },
          });
        }
      } else {
        // Create student with existing template applied directly
        const studentRes = await api.post('/api/students', {
          name: name.trim(),
          academic_year: yearInt,
          template_id: templateId,
        });

        const createdStudent = studentRes?.student;
        if (!createdStudent) throw new Error('Failed to create student');

        onClose();
        if (onSuccess) {
          onSuccess(studentRes, false);
        } else {
          navigate(`/students/${createdStudent.id}`, {
            state: { from },
          });
        }
      }
    } catch (err) {
      setError(err.message || 'Failed to add student');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="bg-surface-container-lowest dark:bg-zinc-900 rounded-2xl shadow-xl w-full max-w-md p-5 border border-outline-variant dark:border-zinc-800">
        <h2 className="font-semibold text-base mb-4 text-on-surface dark:text-zinc-100">
          Add New Student
        </h2>

        {error && (
          <div className="mb-4 p-2 text-xs text-urgency-red bg-urgency-red/10 border border-urgency-red/20 rounded-lg">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Full Name */}
          <div className="space-y-1">
            <label
              htmlFor="student-full-name"
              className="block text-xs font-medium text-on-surface-variant dark:text-zinc-400 uppercase tracking-wide"
            >
              Full Name <span className="text-urgency-red">*</span>
            </label>
            <input
              id="student-full-name"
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

          {/* Academic Year */}
          <div className="space-y-1">
            <label
              htmlFor="student-academic-year"
              className="block text-xs font-medium text-on-surface-variant dark:text-zinc-400 uppercase tracking-wide"
            >
              Academic Year <span className="text-urgency-red">*</span>
            </label>
            <input
              id="student-academic-year"
              name="academic_year"
              type="number"
              min="2000"
              max="2100"
              required
              value={academicYear}
              onChange={(e) =>
                setAcademicYear(e.target.value === '' ? '' : parseInt(e.target.value, 10))
              }
              placeholder="e.g. 2026"
              className="w-full rounded-lg border border-outline-variant dark:border-zinc-700 bg-surface dark:bg-zinc-800 text-on-surface dark:text-zinc-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-secondary/40"
            />
          </div>

          {/* Workflow Template Dropdown */}
          <div className="space-y-1">
            <label
              htmlFor="student-template-select"
              className="block text-xs font-medium text-on-surface-variant dark:text-zinc-400 uppercase tracking-wide"
            >
              Workflow Template <span className="text-urgency-red">*</span>
            </label>
            <select
              id="student-template-select"
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              required
              className="w-full rounded-lg border border-outline-variant dark:border-zinc-700 bg-surface dark:bg-zinc-800 text-on-surface dark:text-zinc-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-secondary/40"
            >
              <option value="">-- Choose a template --</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
              <option value="__custom__">Custom template…</option>
            </select>
          </div>

          {/* Template Name animated slide-in */}
          <div
            className={`overflow-hidden transition-all duration-300 ease-in-out ${
              isCustom ? 'max-h-24 opacity-100 pt-1' : 'max-h-0 opacity-0 pt-0 pointer-events-none'
            }`}
          >
            <div className="space-y-1">
              <label
                htmlFor="student-custom-template-name"
                className="block text-xs font-medium text-on-surface-variant dark:text-zinc-400 uppercase tracking-wide"
              >
                Template Name <span className="text-urgency-red">*</span>
              </label>
              <input
                id="student-custom-template-name"
                type="text"
                placeholder="e.g. MBA Workflow 2026"
                value={customTemplateName}
                onChange={(e) => setCustomTemplateName(e.target.value)}
                required={isCustom}
                className="w-full rounded-lg border border-outline-variant dark:border-zinc-700 bg-surface dark:bg-zinc-800 text-on-surface dark:text-zinc-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-secondary/40"
              />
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
              {submitting ? 'Adding…' : 'Add Student'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

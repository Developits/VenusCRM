/**
 * src/pages/StudentTimeline.jsx
 * GET /api/students/:id — pipeline stages + standalone subtasks.
 * Edit Workflow slide panel with full CRUD + save-workflow API.
 */
import { useState, useEffect, useCallback } from 'react';
import { useParams, Link, useNavigate, useLocation, useOutletContext } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api.js';
import SubtaskRow from '../components/SubtaskRow.jsx';
import PriorityPill from '../components/PriorityPill.jsx';
import DeadlineStatus from '../components/DeadlineStatus.jsx';
import SlidePanel from '../components/SlidePanel.jsx';
import EditStudentModal from '../components/EditStudentModal.jsx';


// ── Helpers ──────────────────────────────────────────────
function today() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
/** "2026-11-25" → "25 nov" for collapsed chip display */
function fmtDate(iso) {
  if (!iso) return null;
  const [, m, d] = iso.split('-');
  return `${parseInt(d, 10)} ${MONTHS[parseInt(m, 10) - 1]}`;
}
/** Date object → ISO "YYYY-MM-DD", year forced to academicYear */
function dateToIso(d, academicYear) {
  if (!d) return '';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${academicYear}-${mm}-${dd}`;
}

function enrichSubtask(sub) {
  const is_open = sub.is_open !== undefined ? Boolean(sub.is_open) : (sub.computed_is_open === 1);
  const due_days = sub.due_days !== undefined ? sub.due_days : (sub.computed_due_days ?? null);
  return { ...sub, is_open, due_days };
}

// Stage state classification
function stageState(stage) {
  const subs = stage.subtasks || [];
  if (subs.length === 0) return 'pending';
  if (subs.every(s => s.is_completed)) return 'completed';
  if (subs.some(s => s.is_open && !s.is_completed)) return 'active';
  return 'pending';
}

const STATE_CONFIG = {
  completed: {
    badgeCls: 'bg-urgency-green text-white',
    badgeIcon: 'check',
    pill: <span className="text-xs font-medium text-urgency-green bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-900/50 rounded-full px-2 py-0.5">Stage Completed</span>,
    connectorCls: 'bg-urgency-green',
  },
  active: {
    badgeCls: 'bg-secondary text-on-secondary',
    badgeIcon: 'edit',
    pill: <span className="text-xs font-medium text-secondary bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 rounded-full px-2 py-0.5">In Progress</span>,
    connectorCls: 'bg-secondary',
    label: 'Current Active Stage',
  },
  pending: {
    badgeCls: 'bg-outline-variant text-on-surface-variant dark:bg-zinc-700 dark:text-zinc-400',
    badgeIcon: 'lock',
    pill: <span className="text-xs font-medium text-on-surface-variant bg-surface-container dark:bg-zinc-800 border border-outline-variant dark:border-zinc-700 rounded-full px-2 py-0.5">Pending Previous Stage</span>,
    connectorCls: 'bg-outline-variant dark:bg-zinc-700',
  },
};

// ── Main Component ────────────────────────────────────────
export default function StudentTimeline() {
  const { user } = useOutletContext() || {};
  const queryClient = useQueryClient();
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const location = useLocation();
  const [showEditName, setShowEditName] = useState(false);
  const [editOpen, setEditOpen] = useState(() => Boolean(location.state?.openEdit));
  const [showStandalone, setShowStandalone] = useState(false);
  const [editingStandalone, setEditingStandalone] = useState(null);
  const [selectedTemplate, setSelectedTemplate] = useState('');
  const [academicYear, setAcademicYear] = useState(() => new Date().getFullYear());
  const [applyingTemplate, setApplyingTemplate] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();
  const origin = location.state?.from;
  const backTo = origin || '/';

  async function handleDeleteStandalone(subtaskId) {
    if (!window.confirm('Are you sure you want to delete this standalone task?')) return;
    try {
      await api.delete(`/api/subtasks/${subtaskId}`);
      handleMutationSuccess();
    } catch (err) {
      alert(err.message || 'Failed to delete subtask');
    }
  }

  useEffect(() => {
    if (location.state?.openEdit) {
      setEditOpen(true);
    }
  }, [location.state?.openEdit]);

  function handleBack(e) {
    if (e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    if (typeof window !== 'undefined' && window.history?.state?.idx > 0) {
      navigate(-1);
    } else {
      navigate(backTo);
    }
  }

  async function handleDeleteStudent() {
    if (!data?.student) return;
    if (confirm(`Delete student "${data.student.name}"? This action cannot be undone.`)) {
      setDeleting(true);
      try {
        await api.delete(`/api/students/${id}`);
        queryClient.setQueryData(['dashboard'], (old) => {
          if (!old?.students) return old;
          return {
            ...old,
            students: old.students.filter(s => s.id !== id),
          };
        });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        navigate(origin || '/students', { replace: true });
      } catch (err) {
        alert(err.message);
        setDeleting(false);
      }
    }
  }

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const d = await api.get(`/api/students/${id}`);
      if (d) {
        setData(d);
        if (d.student?.academic_year) {
          setAcademicYear(d.student.academic_year);
        }
      }
    } catch (err) {
      if (!silent) setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const { data: templatesData } = useQuery({
    queryKey: ['templates'],
    queryFn: () => api.get('/api/templates'),
    staleTime: 5 * 60_000,
  });
  const templates = templatesData?.templates ?? [];

  const { data: usersData } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.get('/api/users'),
    staleTime: 5 * 60_000,
  });
  const users = usersData?.users ?? [];

  async function handleToggle(subtaskId, wasCompleted) {
    // Optimistic
    setData(prev => {
      if (!prev) return prev;
      const toggleSub = (sub) => sub.id === subtaskId ? { ...sub, is_completed: wasCompleted ? 0 : 1 } : sub;
      return {
        ...prev,
        stages: (prev.stages || []).map(stage => ({ ...stage, subtasks: stage.subtasks.map(toggleSub) })),
        standalone_subtasks: (prev.standalone_subtasks || []).map(toggleSub),
      };
    });
    try {
      await api.patch(`/api/subtasks/${subtaskId}/toggle`);
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      alert(err.message || 'Failed to toggle subtask');
    }
    load(true);
  }

  async function handleApplyTemplate(e) {
    e.preventDefault();
    if (!selectedTemplate) return;
    const yearInt = parseInt(academicYear, 10);
    if (!yearInt || isNaN(yearInt)) {
      alert('Please select or enter a valid academic year (integer).');
      return;
    }
    setApplyingTemplate(true);
    try {
      await api.post(`/api/students/${id}/apply-template`, {
        template_id: selectedTemplate,
        academic_year: yearInt,
      });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      load();
    } catch (err) {
      alert(err.message);
    } finally {
      setApplyingTemplate(false);
    }
  }

  const handleMutationSuccess = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    load();
  }, [queryClient, load]);

  if (loading) return <div className="flex justify-center h-64 items-center text-on-surface-variant dark:text-zinc-500"><span className="material-symbols-outlined animate-spin text-[32px]">progress_activity</span></div>;
  if (error) return <div className="flex flex-col items-center justify-center h-64 gap-2 text-on-surface-variant"><span className="material-symbols-outlined text-urgency-red text-[40px]">error</span><p className="text-sm">{error}</p><button onClick={() => load()} className="text-sm text-secondary hover:underline">Retry</button></div>;
  if (!data) return null;

  const { student, stages = [], standalone_subtasks = [] } = data;
  const hasTemplate = Boolean(student.template_id);

  // Enrich subtasks with computed fields
  const allSubs = [...stages.flatMap(s => s.subtasks || []), ...(standalone_subtasks || [])];
  const enrichedStages = stages.map(stage => ({
    ...stage,
    subtasks: (stage.subtasks || []).map(sub => enrichSubtask(sub, stages, allSubs)),
  }));
  const enrichedStandalone = (standalone_subtasks || []).map(sub => enrichSubtask(sub, stages, allSubs));

  return (
    <div className="max-w-5xl mx-auto px-4 py-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div className="flex items-start gap-3 min-w-0">
          <Link
            to={backTo}
            onClick={handleBack}
            className="text-on-surface-variant hover:text-on-surface dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors mt-0.5 shrink-0"
            title="Back"
            aria-label="Back"
          >
            <span className="material-symbols-outlined text-[20px]">arrow_back</span>
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold text-on-surface dark:text-zinc-100 truncate">{student.name}</h1>
              {user?.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => setShowEditName(true)}
                  className="p-1 text-on-surface-variant dark:text-zinc-400 hover:text-secondary hover:bg-surface-container dark:hover:bg-zinc-800 rounded transition-colors"
                  title="Edit student name"
                  aria-label="Edit student name"
                >
                  <span className="material-symbols-outlined text-[18px]">edit</span>
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-on-surface-variant dark:text-zinc-400 mt-0.5">
              {student.template_name && <span>{student.template_name}</span>}
              {student.academic_year && (
                <span>• Academic Year {student.academic_year}</span>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasTemplate && (
            <>
              <button
                onClick={() => setShowStandalone(true)}
                className="flex items-center gap-1 text-sm border border-outline-variant dark:border-zinc-700 text-on-surface-variant dark:text-zinc-400 px-3 py-1.5 rounded-lg hover:bg-surface-container dark:hover:bg-zinc-800 transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]">add_task</span>
                Standalone Task
              </button>
              <button
                onClick={() => setEditOpen(true)}
                className="flex items-center gap-1 text-sm bg-secondary text-on-secondary px-3 py-1.5 rounded-lg hover:bg-secondary/90 transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]">edit</span>
                Edit Workflow
              </button>
            </>
          )}
          <button
            onClick={handleDeleteStudent}
            disabled={deleting}
            className="flex items-center gap-1 text-sm text-urgency-red border border-urgency-red/30 px-3 py-1.5 rounded-lg hover:bg-urgency-red/10 transition-colors disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[16px]">delete</span>
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>

      {/* No template: select template */}
      {!hasTemplate && (
        <NoTemplateState
          templates={templates}
          selectedTemplate={selectedTemplate}
          setSelectedTemplate={setSelectedTemplate}
          academicYear={academicYear}
          setAcademicYear={setAcademicYear}
          onApply={handleApplyTemplate}
          applying={applyingTemplate}
          studentName={student.name}
          studentId={id}
          onCreated={handleMutationSuccess}
        />
      )}

      {/* Configured: pipeline + standalone */}
      {hasTemplate && (
        <div className="grid md:grid-cols-[1fr_300px] gap-6 items-start">
          {/* Pipeline */}
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-on-surface-variant dark:text-zinc-400 mb-4">Workflow Pipeline</h2>
            <PipelineView stages={enrichedStages} onToggle={handleToggle} />
          </div>

          {/* Standalone */}
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-on-surface-variant dark:text-zinc-400 mb-4">Standalone Tasks</h2>
            <StandaloneCard
              subtasks={enrichedStandalone}
              onToggle={handleToggle}
              onEdit={sub => setEditingStandalone(sub)}
              onDelete={handleDeleteStandalone}
            />
          </div>
        </div>
      )}

      {/* Edit Workflow Panel */}
      <EditWorkflowPanel
        open={editOpen}
        onClose={() => setEditOpen(false)}
        studentId={id}
        stages={stages}
        users={users}
        academicYear={student.academic_year}
        onSaved={handleMutationSuccess}
      />

      {/* Add / Edit Standalone Panel */}
      <AddStandalonePanel
        open={showStandalone || Boolean(editingStandalone)}
        onClose={() => {
          setShowStandalone(false);
          setEditingStandalone(null);
        }}
        studentId={id}
        initialData={editingStandalone}
        users={users}
        stages={stages}
        allSubs={allSubs}
        academicYear={student.academic_year}
        onSaved={handleMutationSuccess}
      />

      {/* Edit Student Name Modal */}
      {data?.student && (
        <EditStudentModal
          isOpen={showEditName}
          onClose={() => setShowEditName(false)}
          student={data.student}
          onSuccess={(updated) => {
            setData((prev) => (prev ? { ...prev, student: { ...prev.student, name: updated.name } } : prev));
            queryClient.invalidateQueries({ queryKey: ['dashboard'] });
          }}
        />
      )}
    </div>
  );
}

// ── Pipeline View ─────────────────────────────────────────
function PipelineView({ stages, onToggle }) {
  if (stages.length === 0) return <p className="text-sm text-on-surface-variant italic">No stages defined.</p>;

  return (
    <div className="space-y-0">
      {stages.map((stage, i) => {
        const state = stageState(stage);
        const cfg = STATE_CONFIG[state];
        const isLast = i === stages.length - 1;

        return (
          <div key={stage.id} className="flex gap-3">
            {/* Left: connector line + badge */}
            <div className="flex flex-col items-center">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${cfg.badgeCls}`}>
                <span className="material-symbols-outlined text-[14px]">{cfg.badgeIcon}</span>
              </div>
              {!isLast && (
                <div className={`w-0.5 flex-1 min-h-[24px] mt-1 ${cfg.connectorCls}`} />
              )}
            </div>

            {/* Right: stage card */}
            <div className={`flex-1 mb-4 rounded-xl border bg-surface-container-lowest dark:bg-zinc-900 overflow-hidden
              ${state === 'active' ? 'border-secondary/40 dark:border-secondary/30' : 'border-outline-variant dark:border-zinc-800'}`}>
              <div className="px-4 py-3 flex flex-wrap items-center gap-2 border-b border-outline-variant dark:border-zinc-800">
                <span className="text-sm font-semibold text-on-surface dark:text-zinc-100 flex-1">{stage.name}</span>
                {cfg.pill}
                {cfg.label && <span className="text-xs text-on-surface-variant dark:text-zinc-400 italic">{cfg.label}</span>}
              </div>
              <div className="divide-y divide-outline-variant/40 dark:divide-zinc-800 px-4">
                {(stage.subtasks || []).map(sub => (
                  <SubtaskRow key={sub.id} subtask={sub} onToggle={onToggle} />
                ))}
                {(stage.subtasks || []).length === 0 && (
                  <p className="text-xs text-on-surface-variant italic py-3">No subtasks</p>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Standalone Card ───────────────────────────────────────
function StandaloneCard({ subtasks, onToggle, onEdit, onDelete }) {
  return (
    <div className="rounded-xl border border-outline-variant dark:border-zinc-800 bg-surface-container-lowest dark:bg-zinc-900 overflow-hidden">
      {subtasks.length === 0 ? (
        <p className="text-xs text-on-surface-variant italic px-4 py-4">No standalone tasks.</p>
      ) : (
        <div className="divide-y divide-outline-variant/40 dark:divide-zinc-800 px-4">
          {subtasks.map(sub => (
            <div key={sub.id} className="flex items-start justify-between gap-1 group py-0.5">
              <div className="flex-1 min-w-0">
                <SubtaskRow subtask={sub} onToggle={onToggle} />
              </div>
              <div className="flex items-center gap-0.5 mt-1 shrink-0">
                <IconBtn
                  onClick={() => onEdit && onEdit(sub)}
                  icon="edit"
                  title="Edit standalone task"
                  cls="hover:text-secondary"
                />
                <IconBtn
                  onClick={() => onDelete && onDelete(sub.id)}
                  icon="delete"
                  title="Delete standalone task"
                  cls="hover:text-urgency-red"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── No Template State ─────────────────────────────────────
function NoTemplateState({
  templates,
  selectedTemplate,
  setSelectedTemplate,
  academicYear,
  setAcademicYear,
  onApply,
  applying,
  studentName,
  studentId,
  onCreated,
}) {
  const [showCustom, setShowCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [creating, setCreating] = useState(false);

  const currentYear = new Date().getFullYear();
  const standardYears = [
    currentYear - 1,
    currentYear,
    currentYear + 1,
    currentYear + 2,
    currentYear + 3,
    currentYear + 4,
  ];
  const isStandard = standardYears.includes(Number(academicYear));
  const [customMode, setCustomMode] = useState(false);
  const showCustomInput = customMode || (!isStandard && Boolean(academicYear));

  async function handleCreate(e) {
    e.preventDefault();
    if (!customName.trim()) return;
    const trimmed = customName.trim();
    if (templates.some(t => t.name.toLowerCase() === trimmed.toLowerCase())) {
      alert(`A template named "${trimmed}" already exists. Please choose a different name.`);
      return;
    }
    setCreating(true);
    try {
      const yearInt = parseInt(academicYear, 10) || currentYear;
      await api.post(`/api/students/${studentId}/create-custom-template`, {
        name: customName.trim(),
        tasks: [],
        academic_year: yearInt,
      });
      onCreated();
    } catch (err) {
      alert(err.message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="flex flex-col items-center justify-center py-16 gap-6">
      <div className="w-full max-w-md bg-surface-container-lowest dark:bg-zinc-900 rounded-2xl border border-outline-variant dark:border-zinc-800 p-6 shadow-sm">
        <h2 className="text-base font-semibold text-on-surface dark:text-zinc-100 mb-1">
          Select a Workflow Template
        </h2>
        <p className="text-sm text-on-surface-variant dark:text-zinc-400 mb-5">for {studentName}</p>

        {templates.length > 0 ? (
          <form onSubmit={onApply} className="space-y-4">
            <div className="space-y-1">
              <label htmlFor="template-select" className="block text-xs font-medium text-on-surface-variant dark:text-zinc-400 uppercase tracking-wide">
                Workflow Template <span className="text-urgency-red">*</span>
              </label>
              <select
                id="template-select"
                value={selectedTemplate}
                onChange={e => setSelectedTemplate(e.target.value)}
                required
                className="w-full rounded-lg border border-outline-variant dark:border-zinc-700 bg-surface dark:bg-zinc-800
                  text-on-surface dark:text-zinc-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-secondary/40"
              >
                <option value="">-- Choose a template --</option>
                {templates.map(t => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="academic-year-select" className="block text-xs font-medium text-on-surface-variant dark:text-zinc-400 uppercase tracking-wide">
                Academic Year <span className="text-urgency-red">*</span>
              </label>
              <select
                id="academic-year-select"
                name="academic_year_select"
                aria-label="Academic Year Select"
                value={showCustomInput ? 'custom' : (academicYear || '')}
                onChange={e => {
                  if (e.target.value === 'custom') {
                    setCustomMode(true);
                  } else {
                    setCustomMode(false);
                    setAcademicYear(parseInt(e.target.value, 10));
                  }
                }}
                className="w-full rounded-lg border border-outline-variant dark:border-zinc-700 bg-surface dark:bg-zinc-800
                  text-on-surface dark:text-zinc-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-secondary/40"
              >
                {standardYears.map(y => (
                  <option key={y} value={y}>{y}</option>
                ))}
                <option value="custom">Other / Custom Year…</option>
              </select>

              {showCustomInput && (
                <div className="mt-2">
                  <input
                    id="academic-year"
                    name="academic_year"
                    aria-label="Academic Year"
                    type="number"
                    min="2000"
                    max="2100"
                    value={academicYear}
                    onChange={e => setAcademicYear(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
                    required
                    placeholder="Enter academic year (e.g. 2030)"
                    className="w-full rounded-lg border border-outline-variant dark:border-zinc-700 bg-surface dark:bg-zinc-800
                      text-on-surface dark:text-zinc-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-secondary/40"
                    autoFocus
                  />
                </div>
              )}
              <p className="text-[11px] text-on-surface-variant dark:text-zinc-500">
                Used to compute task deadlines (e.g. {academicYear || currentYear}-11-30).
              </p>
            </div>

            <button
              type="submit"
              disabled={applying || !selectedTemplate || !academicYear}
              className="w-full bg-secondary text-on-secondary font-medium text-sm py-2 rounded-lg hover:bg-secondary/90 transition disabled:opacity-60"
            >
              {applying ? 'Applying…' : 'Apply Template'}
            </button>
          </form>
        ) : (
          <p className="text-sm text-on-surface-variant italic">No templates available.</p>
        )}

        <div className="mt-4 border-t border-outline-variant dark:border-zinc-800 pt-4">
          {!showCustom ? (
            <button
              onClick={() => setShowCustom(true)}
              className="w-full border border-outline-variant dark:border-zinc-700 text-on-surface-variant dark:text-zinc-400 text-sm py-2 rounded-lg hover:bg-surface-container dark:hover:bg-zinc-800 transition"
            >
              Create Custom Template
            </button>
          ) : (
            <form onSubmit={handleCreate} className="space-y-3">
              <input
                autoFocus
                required
                type="text"
                placeholder="Template name"
                value={customName}
                onChange={e => setCustomName(e.target.value)}
                className="w-full rounded-lg border border-outline-variant dark:border-zinc-700 bg-surface dark:bg-zinc-800
                  text-on-surface dark:text-zinc-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-secondary/40"
              />
              <div className="space-y-1">
                <label htmlFor="custom-academic-year" className="block text-xs font-medium text-on-surface-variant dark:text-zinc-400 uppercase tracking-wide">
                  Academic Year
                </label>
                <input
                  id="custom-academic-year"
                  name="academic_year"
                  type="number"
                  min="2000"
                  max="2100"
                  value={academicYear}
                  onChange={e => setAcademicYear(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
                  required
                  placeholder="YYYY"
                  className="w-full rounded-lg border border-outline-variant dark:border-zinc-700 bg-surface dark:bg-zinc-800
                    text-on-surface dark:text-zinc-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-secondary/40"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowCustom(false)}
                  className="flex-1 border border-outline-variant dark:border-zinc-700 text-on-surface-variant text-sm py-1.5 rounded-lg hover:bg-surface-container transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="flex-1 bg-secondary text-on-secondary text-sm py-1.5 rounded-lg hover:bg-secondary/90 transition disabled:opacity-60"
                >
                  {creating ? 'Creating…' : 'Create'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Add / Edit Standalone Panel ───────────────────────────
function AddStandalonePanel({ open, onClose, studentId, initialData, users, stages, allSubs, academicYear, onSaved }) {
  const defaultAssignee = users[0]?.id || '';
  const now = new Date();
  const defaultYear = academicYear || now.getFullYear();
  const currentMonth = String(now.getMonth() + 1).padStart(2, '0');
  const currentDay = String(now.getDate()).padStart(2, '0');
  const defaultDeadline = `${defaultYear}-${currentMonth}-${currentDay}`;
  const empty = { name: '', description: '', priority: 'green', assigned_user_id: defaultAssignee, deadline_date: defaultDeadline, duration_days: 1, dependency_type: 'none', dependency_task_id: '', dependency_subtask_id: '', opening_date: '' };
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      if (initialData) {
        setForm({
          name: initialData.name || '',
          description: initialData.description || '',
          priority: initialData.priority || 'green',
          assigned_user_id: initialData.assigned_user_id || users[0]?.id || '',
          deadline_date: initialData.deadline_date || defaultDeadline,
          duration_days: initialData.duration_days ?? 1,
          dependency_type: initialData.dependency_type || 'none',
          dependency_task_id: initialData.dependency_task_id || '',
          dependency_subtask_id: initialData.dependency_subtask_id || '',
          opening_date: initialData.opening_date || '',
        });
      } else {
        setForm({
          ...empty,
          deadline_date: defaultDeadline,
          assigned_user_id: users[0]?.id || '',
        });
      }
    }
  }, [open, initialData, users, defaultDeadline]);

  function set(k, v) { setForm(f => ({ ...f, [k]: v })); }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        assigned_user_id: form.assigned_user_id || users[0]?.id || null,
        dependency_task_id: form.dependency_type === 'task' ? form.dependency_task_id : null,
        dependency_subtask_id: form.dependency_type === 'subtask' ? form.dependency_subtask_id : null,
        opening_date: form.dependency_type === 'date' ? form.opening_date : null,
        duration_days: Number(form.duration_days) || 1,
      };
      if (initialData?.id) {
        await api.patch(`/api/subtasks/${initialData.id}`, payload);
      } else {
        await api.post(`/api/students/${studentId}/standalone-subtasks`, payload);
      }
      setForm({ ...empty, assigned_user_id: users[0]?.id || '' });
      onClose();
      onSaved();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SlidePanel open={open} onClose={onClose} title={initialData ? 'Edit Standalone Task' : 'Add Standalone Task'}>
      <form onSubmit={handleSave} className="p-4 space-y-4">
        <Field label="Name" required>
          <input required type="text" value={form.name} onChange={e => set('name', e.target.value)}
            className={INPUT_CLS} placeholder="Task name" />
        </Field>
        <Field label="Description">
          <textarea value={form.description} onChange={e => set('description', e.target.value)}
            className={INPUT_CLS + ' min-h-[72px] resize-y'} placeholder="Optional description" />
        </Field>
        <Field label="Priority">
          <select value={form.priority} onChange={e => set('priority', e.target.value)} className={INPUT_CLS}>
            <option value="red">High (Red)</option>
            <option value="yellow">Medium (Yellow)</option>
            <option value="green">Low (Blue)</option>
          </select>
        </Field>
        <Field label="Assignee" required>
          <select required value={form.assigned_user_id || users[0]?.id || ''} onChange={e => set('assigned_user_id', e.target.value)} className={INPUT_CLS}>
            {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Field>
        <Field label="Duration (days)" required>
          <input required type="number" min={1} value={form.duration_days} onChange={e => set('duration_days', e.target.value)} className={INPUT_CLS} />
        </Field>
        <Field label="Deadline" required>
          <DayMonthPicker
            value={form.deadline_date}
            onChange={v => set('deadline_date', v)}
            academicYear={academicYear}
            className={INPUT_CLS}
          />
        </Field>
        <Field label="Opening Condition">
          <select value={form.dependency_type} onChange={e => set('dependency_type', e.target.value)} className={INPUT_CLS}>
            <option value="none">Open immediately</option>
            <option value="date">On a date</option>
            <option value="task">After a stage completes</option>
            <option value="subtask">After a subtask completes</option>
          </select>
        </Field>
        {form.dependency_type === 'date' && (
          <Field label="Opening Date">
            <DayMonthPicker
              value={form.opening_date}
              onChange={v => set('opening_date', v)}
              academicYear={academicYear}
              className={INPUT_CLS}
            />
          </Field>
        )}
        {form.dependency_type === 'task' && (
          <Field label="After Stage">
            <select value={form.dependency_task_id} onChange={e => set('dependency_task_id', e.target.value)} className={INPUT_CLS}>
              <option value="">-- Select stage --</option>
              {stages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
        )}
        {form.dependency_type === 'subtask' && (
          <Field label="After Subtask">
            <select value={form.dependency_subtask_id} onChange={e => set('dependency_subtask_id', e.target.value)} className={INPUT_CLS}>
              <option value="">-- Select subtask --</option>
              {allSubs.filter(s => !initialData || s.id !== initialData.id).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
        )}
        <button type="submit" disabled={saving}
          className="w-full bg-secondary text-on-secondary text-sm font-medium py-2 rounded-lg hover:bg-secondary/90 transition disabled:opacity-60">
          {saving ? 'Saving…' : initialData ? 'Save Changes' : 'Add Standalone Task'}
        </button>
      </form>
    </SlidePanel>
  );
}

// ── Edit Workflow Panel ───────────────────────────────────
function EditWorkflowPanel({ open, onClose, studentId, stages, users, academicYear, onSaved }) {
  const [tasks, setTasks] = useState([]);
  const [saving, setSaving] = useState(false);

  // Seed tasks from stages on open
  useEffect(() => {
    if (open) {
      setTasks(stages.map((stage, si) => ({
        _key: stage.id || `t-${si}`,
        id: stage.id,
        name: stage.name,
        description: stage.description || '',
        position: stage.position || si,
        subtasks: (stage.subtasks || []).map((sub, sj) => ({
          _key: sub.id || `s-${si}-${sj}`,
          id: sub.id,
          name: sub.name,
          description: sub.description || '',
          priority: sub.priority || 'green',
          assigned_user_id: sub.assigned_user_id || users[0]?.id || '',
          duration_days: sub.duration_days || 1,
          dependency_type: sub.dependency_type || 'none',
          dependency_task_id: sub.dependency_task_id || '',
          dependency_subtask_id: sub.dependency_subtask_id || '',
          opening_date: sub.opening_date || '',
          deadline_date: sub.deadline_date || '',
          position: sub.position || sj,
        })),
      })));
    }
  }, [open, stages, users]);

  function moveTask(i, dir) {
    setTasks(prev => {
      const arr = [...prev];
      const j = i + dir;
      if (j < 0 || j >= arr.length) return prev;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      return arr;
    });
  }

  function moveSubtask(ti, si, dir) {
    setTasks(prev => prev.map((task, idx) => {
      if (idx !== ti) return task;
      const arr = [...task.subtasks];
      const j = si + dir;
      if (j < 0 || j >= arr.length) return task;
      [arr[si], arr[j]] = [arr[j], arr[si]];
      return { ...task, subtasks: arr };
    }));
  }

  function addTask() {
    const now = Date.now();
    const nowDate = new Date();
    const defaultYear = academicYear || nowDate.getFullYear();
    const mm = String(nowDate.getMonth() + 1).padStart(2, '0');
    const dd = String(nowDate.getDate()).padStart(2, '0');
    const defaultDeadline = `${defaultYear}-${mm}-${dd}`;
    setTasks(prev => [...prev, {
      _key: `new-t-${now}`, id: null, name: '', description: '', position: prev.length,
      subtasks: [{
        _key: `new-s-${now}-0`, id: null, name: '', description: '', priority: 'green',
        assigned_user_id: users[0]?.id || '', duration_days: 1,
        dependency_type: 'none', dependency_task_id: '',
        dependency_subtask_id: '', opening_date: '', deadline_date: defaultDeadline, position: 0,
      }],
    }]);
  }

  function deleteTask(ti) {
    setTasks(prev => prev.filter((_, i) => i !== ti));
  }

  function updateTask(ti, field, val) {
    setTasks(prev => prev.map((t, i) => i === ti ? { ...t, [field]: val } : t));
  }

  function addSubtask(ti) {
    const key = `new-s-${Date.now()}`;
    const nowDate = new Date();
    const defaultYear = academicYear || nowDate.getFullYear();
    const mm = String(nowDate.getMonth() + 1).padStart(2, '0');
    const dd = String(nowDate.getDate()).padStart(2, '0');
    const defaultDeadline = `${defaultYear}-${mm}-${dd}`;
    setTasks(prev => prev.map((t, i) => {
      if (i !== ti) return t;
      return {
        ...t, subtasks: [...t.subtasks, {
          _key: key, id: null, name: '', description: '', priority: 'green',
          assigned_user_id: users[0]?.id || '', duration_days: 1, dependency_type: 'none',
          dependency_task_id: '', dependency_subtask_id: '', opening_date: '', deadline_date: defaultDeadline, position: t.subtasks.length,
        }],
      };
    }));
  }

  function deleteSubtask(ti, si) {
    setTasks(prev => prev.map((t, i) => {
      if (i !== ti) return t;
      return { ...t, subtasks: t.subtasks.filter((_, j) => j !== si) };
    }));
  }

  function updateSubtask(ti, si, field, val) {
    setTasks(prev => prev.map((t, i) => {
      if (i !== ti) return t;
      return { ...t, subtasks: t.subtasks.map((s, j) => j === si ? { ...s, [field]: val } : s) };
    }));
  }

  function buildPayload() {
    return tasks.map((t, ti) => ({
      id: t.id || null,
      name: t.name,
      description: t.description,
      position: ti,
      subtasks: t.subtasks.map((s, si) => ({
        id: s.id || null,
        name: s.name,
        description: s.description,
        priority: s.priority,
        assigned_user_id: s.assigned_user_id || users[0]?.id || null,
        duration_days: Number(s.duration_days) || 1,
        dependency_type: s.dependency_type,
        dependency_task_id: s.dependency_type === 'task' ? (s.dependency_task_id || null) : null,
        dependency_subtask_id: s.dependency_type === 'subtask' ? (s.dependency_subtask_id || null) : null,
        opening_date: s.dependency_type === 'date' ? (s.opening_date || null) : null,
        deadline_date: s.deadline_date || null,
        position: si,
      })),
    }));
  }

  async function handleImplement() {
    if (tasks.some(t => t.subtasks.some(s => !s.deadline_date || !s.duration_days))) return;
    setSaving(true);
    try {
      await api.post(`/api/students/${studentId}/save-workflow`, { mode: 'implement', tasks: buildPayload() });
      onClose();
      onSaved();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleFork() {
    if (tasks.some(t => t.subtasks.some(s => !s.deadline_date || !s.duration_days))) return;
    const name = window.prompt('Enter a name for the new custom template:');
    if (!name || !name.trim()) return;
    const trimmed = name.trim();

    try {
      const tmplsRes = await api.get('/api/templates').catch(() => null);
      const existingNames = (tmplsRes?.templates || []).map(t => t.name.toLowerCase());
      if (existingNames.includes(trimmed.toLowerCase())) {
        alert(`A template named "${trimmed}" already exists. Please choose a different name.`);
        return;
      }
    } catch {}

    setSaving(true);
    try {
      await api.post(`/api/students/${studentId}/save-workflow`, { mode: 'fork', new_template_name: trimmed, tasks: buildPayload() });
      onClose();
      onSaved();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  // Collect all subtask options for dependency selects
  const allSubtasks = tasks.flatMap(t => t.subtasks);
  // Disable save when any subtask is missing deadline or duration
  const hasInvalid = tasks.some(t => t.subtasks.some(s => !s.deadline_date || !s.duration_days));

  return (
    <SlidePanel open={open} onClose={onClose} title="Edit Workflow">
      <div className="p-4 space-y-4">
        {tasks.map((task, ti) => (
          <div key={task._key} className="rounded-xl border border-outline-variant dark:border-zinc-800 bg-surface-container-low dark:bg-zinc-800/40 overflow-hidden">
            {/* Task header */}
            <div className="flex items-center gap-2 px-3 py-2 border-b border-outline-variant dark:border-zinc-800 bg-surface-container dark:bg-zinc-800/60">
              <span className="text-xs font-semibold text-on-surface-variant dark:text-zinc-400 w-4">{ti + 1}</span>
              <input
                value={task.name}
                onChange={e => updateTask(ti, 'name', e.target.value)}
                className="flex-1 text-sm font-medium bg-transparent border-none outline-none text-on-surface dark:text-zinc-100 placeholder:text-on-surface-variant"
                placeholder="Stage name"
              />
              <div className="flex items-center gap-0.5">
                <IconBtn onClick={() => moveTask(ti, -1)} icon="arrow_upward" title="Move up" disabled={ti === 0} />
                <IconBtn onClick={() => moveTask(ti, 1)} icon="arrow_downward" title="Move down" disabled={ti === tasks.length - 1} />
                <IconBtn onClick={() => deleteTask(ti)} icon="delete" title="Delete stage" cls="hover:text-urgency-red" />
              </div>
            </div>

            {/* Subtasks */}
            <div className="p-2 space-y-2">
              {task.subtasks.map((sub, si) => (
                <SubtaskEditor
                  key={sub._key}
                  sub={sub}
                  si={si}
                  ti={ti}
                  total={task.subtasks.length}
                  users={users}
                  allTasks={tasks}
                  allSubtasks={allSubtasks}
                  onMove={moveSubtask}
                  onDelete={deleteSubtask}
                  onUpdate={updateSubtask}
                  academicYear={academicYear}
                />
              ))}
              <button
                onClick={() => addSubtask(ti)}
                className="flex items-center gap-1 text-xs text-secondary hover:underline px-1 py-1"
              >
                <span className="material-symbols-outlined text-[14px]">add</span>
                Add Subtask
              </button>
            </div>
          </div>
        ))}

        <button
          onClick={addTask}
          className="w-full flex items-center justify-center gap-1 text-sm border-2 border-dashed border-outline-variant dark:border-zinc-700 text-on-surface-variant dark:text-zinc-400 rounded-xl py-2.5 hover:border-secondary hover:text-secondary transition-colors"
        >
          <span className="material-symbols-outlined text-[16px]">add</span>
          Add Stage
        </button>
      </div>

      {/* Save section */}
      <div className="sticky bottom-0 bg-surface-container-lowest dark:bg-zinc-900 border-t border-outline-variant dark:border-zinc-800 px-4 py-3 flex gap-2">
        <button
          onClick={handleImplement}
          disabled={saving || hasInvalid}
          className="flex-1 text-sm bg-secondary text-on-secondary font-medium py-2 rounded-lg hover:bg-secondary/90 transition disabled:opacity-60"
        >
          {saving ? '…' : 'Implement in this template'}
        </button>
        <button
          onClick={handleFork}
          disabled={saving || hasInvalid}
          className="flex-1 text-sm border border-secondary text-secondary font-medium py-2 rounded-lg hover:bg-secondary/10 transition disabled:opacity-60"
        >
          Create custom template
        </button>
      </div>
    </SlidePanel>
  );
}

// ── Subtask Editor ─────────────────────────────────────────
function SubtaskEditor({ sub, si, ti, total, users, allTasks, allSubtasks, onMove, onDelete, onUpdate, academicYear }) {
  const [open, setOpen] = useState(false);
  const u = (f, v) => onUpdate(ti, si, f, v);

  return (
    <div className="rounded-lg border border-outline-variant dark:border-zinc-700 bg-surface-container-lowest dark:bg-zinc-900 overflow-hidden">
      {/* Collapsed header */}
      <div className="flex items-center gap-2 px-3 py-2">
        <span className="material-symbols-outlined text-[14px] text-on-surface-variant dark:text-zinc-500">subdirectory_arrow_right</span>
        <input
          value={sub.name}
          onChange={e => u('name', e.target.value)}
          className="flex-1 min-w-0 text-xs bg-transparent border-none outline-none text-on-surface dark:text-zinc-200 placeholder:text-on-surface-variant"
          placeholder="Subtask name"
        />
        {sub.deadline_date && (
          <span className="text-[11px] text-on-surface-variant dark:text-zinc-400 shrink-0 whitespace-nowrap">
            {fmtDate(sub.deadline_date)}
          </span>
        )}
        {sub.duration_days && (
          <span className="text-[11px] text-on-surface-variant dark:text-zinc-400 shrink-0">
            {sub.duration_days}d
          </span>
        )}
        <PriorityPill priority={sub.priority} />
        <div className="flex items-center gap-0.5">
          <IconBtn onClick={() => onMove(ti, si, -1)} icon="arrow_upward" title="Move up" disabled={si === 0} />
          <IconBtn onClick={() => onMove(ti, si, 1)} icon="arrow_downward" title="Move down" disabled={si === total - 1} />
          <IconBtn onClick={() => setOpen(o => !o)} icon={open ? 'expand_less' : 'expand_more'} title="Toggle fields" />
          <IconBtn onClick={() => onDelete(ti, si)} icon="delete" title="Delete" cls="hover:text-urgency-red" />
        </div>
      </div>

      {/* Expanded fields */}
      {open && (
        <div className="border-t border-outline-variant dark:border-zinc-800 px-3 py-3 space-y-3">
          <Field label="Description">
            <textarea value={sub.description} onChange={e => u('description', e.target.value)}
              className={INPUT_CLS + ' min-h-[60px] resize-y'} placeholder="Optional description" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Priority">
              <select value={sub.priority} onChange={e => u('priority', e.target.value)} className={INPUT_CLS}>
                <option value="red">High (Red)</option>
                <option value="yellow">Medium (Yellow)</option>
                <option value="green">Low (Blue)</option>
              </select>
            </Field>
            <Field label="Assignee" required>
              <select required value={sub.assigned_user_id || users[0]?.id || ''} onChange={e => u('assigned_user_id', e.target.value)} className={INPUT_CLS}>
                {users.map(usr => <option key={usr.id} value={usr.id}>{usr.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Duration (days)" required>
              <input
                type="number" min={1}
                value={sub.duration_days}
                onChange={e => u('duration_days', e.target.value)}
                className={INPUT_CLS}
              />
            </Field>
            <Field label="Deadline" required>
              <DayMonthPicker
                value={sub.deadline_date}
                onChange={v => u('deadline_date', v)}
                academicYear={academicYear}
                className={INPUT_CLS}
              />
            </Field>
          </div>
          <Field label="Opening Condition">
            <select value={sub.dependency_type} onChange={e => u('dependency_type', e.target.value)} className={INPUT_CLS}>
              <option value="none">Open immediately</option>
              <option value="date">On a date</option>
              <option value="task">After a stage completes</option>
              <option value="subtask">After a subtask completes</option>
            </select>
          </Field>
          {sub.dependency_type === 'date' && (
            <Field label="Opening Date">
              <DayMonthPicker
                value={sub.opening_date}
                onChange={v => u('opening_date', v)}
                academicYear={academicYear}
                className={INPUT_CLS}
              />
            </Field>
          )}
          {sub.dependency_type === 'task' && (
            <Field label="After Stage">
              <select value={sub.dependency_task_id} onChange={e => u('dependency_task_id', e.target.value)} className={INPUT_CLS}>
                <option value="">-- Select stage --</option>
                {allTasks.map(t => <option key={t._key} value={t.id || t._key}>{t.name}</option>)}
              </select>
            </Field>
          )}
          {sub.dependency_type === 'subtask' && (
            <Field label="After Subtask">
              <select value={sub.dependency_subtask_id} onChange={e => u('dependency_subtask_id', e.target.value)} className={INPUT_CLS}>
                <option value="">-- Select subtask --</option>
                {allSubtasks.filter(s => s._key !== sub._key).map(s => (
                  <option key={s._key} value={s.id || s._key}>{s.name}</option>
                ))}
              </select>
            </Field>
          )}
        </div>
      )}
    </div>
  );
}

// ── Small utility components ───────────────────────────────
function Field({ label, required, children }) {
  return (
    <div className="space-y-1">
      <label className="block text-[11px] font-medium text-on-surface-variant dark:text-zinc-400 uppercase tracking-wide">
        {label}{required && <span className="text-urgency-red ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}

function IconBtn({ onClick, icon, title, disabled = false, cls = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`p-0.5 text-on-surface-variant dark:text-zinc-500 hover:text-on-surface dark:hover:text-zinc-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors ${cls}`}
    >
      <span className="material-symbols-outlined text-[15px]">{icon}</span>
    </button>
  );
}

const INPUT_CLS = `w-full rounded-lg border border-outline-variant dark:border-zinc-700 bg-surface dark:bg-zinc-800
  text-on-surface dark:text-zinc-100 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-secondary/40 focus:border-secondary transition`;

// ── Day-Month Picker ───────────────────────────────────────
// Two selects (Month + Day). Year is always academicYear — user never sees it.
// Local state tracks partial picks so changing month doesn't reset the parent.
function DayMonthPicker({ value, onChange, academicYear, className }) {
  const [selMonth, setSelMonth] = useState(() => {
    if (value) return parseInt(value.slice(5, 7), 10);
    return new Date().getMonth() + 1;
  });
  const [selDay,   setSelDay]   = useState(() => {
    if (value) return parseInt(value.slice(8, 10), 10);
    return new Date().getDate();
  });

  // Sync when parent resets value to '' (panel re-open / clear)
  useEffect(() => {
    if (!value) {
      const now = new Date();
      setSelMonth(now.getMonth() + 1);
      setSelDay(now.getDate());
    } else {
      setSelMonth(parseInt(value.slice(5, 7), 10));
      setSelDay(parseInt(value.slice(8, 10), 10));
    }
  }, [value]);

  const daysInMonth = new Date(academicYear, selMonth, 0).getDate();

  function handleMonthChange(m) {
    const newMonth = Number(m);
    const clampedDay = selDay > new Date(academicYear, newMonth, 0).getDate() ? 1 : selDay;
    setSelMonth(newMonth);
    setSelDay(clampedDay);
    onChange(`${academicYear}-${String(newMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`);
  }

  function handleDayChange(d) {
    const newDay = Number(d);
    setSelDay(newDay);
    onChange(`${academicYear}-${String(selMonth).padStart(2, '0')}-${String(newDay).padStart(2, '0')}`);
  }

  const cls = className;
  return (
    <div className="grid grid-cols-2 gap-2">
      <select
        value={selMonth}
        onChange={e => handleMonthChange(e.target.value)}
        className={cls}
        aria-label="Month"
      >
        {MONTHS.map((m, i) => (
          <option key={i + 1} value={i + 1}>{m.charAt(0).toUpperCase() + m.slice(1)}</option>
        ))}
      </select>
      <select
        value={selDay}
        onChange={e => handleDayChange(e.target.value)}
        className={cls}
        aria-label="Day"
      >
        {Array.from({ length: daysInMonth }, (_, i) => i + 1).map(d => (
          <option key={d} value={d}>{String(d).padStart(2, '0')}</option>
        ))}
      </select>
    </div>
  );
}

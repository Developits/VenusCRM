/**
 * src/pages/Dashboard.jsx
 * GET /api/dashboard — ranked student list, TanStack Query polling (60s).
 * Checkbox calls PATCH /api/subtasks/:id/toggle with optimistic updates.
 * R17: TanStack Query with optimistic toggle, pause refetch while mutating, update cache directly.
 * R1: Unified AddStudentModal.
 * R3: Removed Unassigned filter tab.
 */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient, useIsMutating } from '@tanstack/react-query';
import { api } from '../api.js';
import SubtaskRow from '../components/SubtaskRow.jsx';
import AddStudentModal from '../components/AddStudentModal.jsx';

export default function Dashboard() {
  const [showAddStudent, setShowAddStudent] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isMutating = useIsMutating();

  const {
    data,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get('/api/dashboard'),
    refetchInterval: isMutating > 0 ? false : 60_000,
  });

  const students = data?.students || [];

  const toggleMutation = useMutation({
    mutationFn: ({ subtaskId }) => api.patch(`/api/subtasks/${subtaskId}/toggle`),
    onMutate: async ({ subtaskId, wasCompleted }) => {
      await queryClient.cancelQueries({ queryKey: ['dashboard'] });
      const previousData = queryClient.getQueryData(['dashboard']);

      queryClient.setQueryData(['dashboard'], (old) => {
        if (!old || !old.students) return old;
        return {
          ...old,
          students: old.students.map((student) => ({
            ...student,
            subtasks: (student.subtasks || []).map((sub) =>
              sub.id === subtaskId ? { ...sub, is_completed: wasCompleted ? 0 : 1 } : sub
            ),
          })),
        };
      });

      return { previousData };
    },
    onError: (err, variables, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(['dashboard'], context.previousData);
      }
      alert(err.message || 'Failed to toggle subtask');
    },
    onSuccess: (resData) => {
      if (resData?.student && resData?.student_id) {
        queryClient.setQueryData(['dashboard'], (old) => {
          if (!old || !old.students) return old;
          return {
            ...old,
            students: old.students.map((s) =>
              s.id === resData.student_id ? { ...s, subtasks: resData.student.subtasks } : s
            ),
          };
        });
      } else {
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      }
    },
  });

  function handleToggle(subtaskId, wasCompleted) {
    toggleMutation.mutate({ subtaskId, wasCompleted });
  }

  // academic_year and newAcademicYear handled in AddStudentModal
  function handleStudentAdded(data, isCustom) {
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    if (data?.student) {
      if (isCustom) {
        navigate(`/students/${data.student.id}`, { state: { from: '/', openEdit: true } });
      } else {
        navigate(`/students/${data.student.id}`, { state: { from: '/' } });
      }
    }
  }

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={error.message || 'Error loading dashboard'} onRetry={() => refetch()} />;

  return (
    <div className="max-w-5xl mx-auto px-4 py-6">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <h1 className="text-xl font-semibold text-on-surface dark:text-zinc-100 flex-1">Dashboard</h1>
        <Link
          to="/students"
          className="flex items-center gap-1 text-sm text-on-surface-variant dark:text-zinc-400 hover:text-on-surface border border-outline-variant dark:border-zinc-700 rounded-lg px-3 py-1.5 transition-colors"
        >
          <span className="material-symbols-outlined text-[16px]">group</span>
          Team Roster
        </Link>
        <button
          onClick={() => setShowAddStudent(true)}
          className="flex items-center gap-1 text-sm bg-secondary text-on-secondary px-3 py-1.5 rounded-lg hover:bg-secondary/90 transition-colors"
        >
          <span className="material-symbols-outlined text-[16px]">add</span>
          New Student
        </button>
      </div>

      {/* Add Student Modal */}
      <AddStudentModal
        isOpen={showAddStudent}
        onClose={() => setShowAddStudent(false)}
        onSuccess={handleStudentAdded}
        from="/"
      />

      {students.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="space-y-0 rounded-xl border border-outline-variant dark:border-zinc-800 overflow-hidden bg-surface-container-lowest dark:bg-zinc-900">
          {/* Table header — desktop only */}
          <div className="hidden md:grid grid-cols-[220px_1fr] border-b border-outline-variant dark:border-zinc-800 px-4 py-2 bg-surface-container dark:bg-zinc-800/50">
            <span className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant dark:text-zinc-400">Student</span>
            <span className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant dark:text-zinc-400">Sub-tasks</span>
          </div>

          {students.map((student, idx) => (
            <StudentRow
              key={student.id}
              student={student}
              onToggle={handleToggle}
              isLast={idx === students.length - 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function StudentRow({ student, onToggle, isLast }) {
  const [expanded, setExpanded] = useState(false);
  const subtasks = student.subtasks || [];
  const open = subtasks.filter(s => s.is_open && !s.is_completed);
  const notOpen = subtasks.filter(s => !s.is_open && !s.is_completed);
  const completed = subtasks.filter(s => s.is_completed);

  const VISIBLE_LIMIT = 3;
  const visibleOpen = expanded ? open : open.slice(0, VISIBLE_LIMIT);
  const remainingSlots = Math.max(0, VISIBLE_LIMIT - visibleOpen.length);
  const visibleNotOpen = expanded ? notOpen : notOpen.slice(0, remainingSlots);
  const visibleCompleted = expanded ? completed : (open.length === 0 && notOpen.length === 0 ? completed.slice(0, VISIBLE_LIMIT) : []);

  const visibleCount = visibleOpen.length + visibleNotOpen.length + visibleCompleted.length;
  const hiddenCount = subtasks.length - visibleCount;

  return (
    <div className={`grid md:grid-cols-[220px_1fr] gap-0 ${!isLast ? 'border-b border-outline-variant dark:border-zinc-800' : ''}`}>
      {/* Student name */}
      <div className="px-4 pt-3 pb-1 md:py-3 md:border-r border-outline-variant dark:border-zinc-800 flex flex-col items-start gap-1">
        <Link
          to={`/students/${student.id}`}
          state={{ from: '/' }}
          className="font-medium text-sm text-secondary hover:underline leading-snug"
        >
          {student.name}
        </Link>
        <div className="flex items-center gap-1.5 text-[10px] text-on-surface-variant dark:text-zinc-500 truncate hidden md:flex">
          {student.template_name && <span>{student.template_name}</span>}
          {student.academic_year && <span>• Intake {student.academic_year}</span>}
        </div>
      </div>

      {/* Subtasks */}
      <div className="px-4 pb-3 pt-1 md:pt-3 space-y-0 divide-y divide-outline-variant/40 dark:divide-zinc-800">
        {visibleOpen.map(sub => (
          <SubtaskRow key={sub.id} subtask={sub} onToggle={onToggle} />
        ))}
        {visibleNotOpen.map(sub => (
          <SubtaskRow key={sub.id} subtask={sub} onToggle={onToggle} />
        ))}
        {visibleCompleted.map(sub => (
          <SubtaskRow key={sub.id} subtask={sub} onToggle={onToggle} />
        ))}
        {subtasks.length === 0 && (
          <p className="text-xs text-on-surface-variant dark:text-zinc-500 italic py-1">No tasks assigned</p>
        )}
        {hiddenCount > 0 && (
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="flex items-center gap-1 text-xs text-secondary hover:underline font-medium focus:outline-none"
            >
              <span className="material-symbols-outlined text-[15px]">expand_more</span>
              Show {hiddenCount} more {hiddenCount === 1 ? 'task' : 'tasks'}…
            </button>
          </div>
        )}
        {expanded && subtasks.length > VISIBLE_LIMIT && (
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="flex items-center gap-1 text-xs text-on-surface-variant dark:text-zinc-400 hover:text-on-surface dark:hover:text-zinc-200 hover:underline focus:outline-none"
            >
              <span className="material-symbols-outlined text-[15px]">expand_less</span>
              Show less
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="flex items-center justify-center h-64 text-on-surface-variant dark:text-zinc-500">
      <span className="material-symbols-outlined animate-spin text-[32px]">progress_activity</span>
    </div>
  );
}

function ErrorState({ message, onRetry }) {
  return (
    <div className="flex flex-col items-center justify-center h-64 gap-3 text-on-surface-variant">
      <span className="material-symbols-outlined text-[40px] text-urgency-red">error</span>
      <p className="text-sm">{message}</p>
      <button onClick={onRetry} className="text-sm text-secondary hover:underline">Retry</button>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center h-64 gap-3 text-on-surface-variant dark:text-zinc-500">
      <span className="material-symbols-outlined text-[48px]">school</span>
      <p className="text-sm">No students yet. Add one to get started.</p>
    </div>
  );
}

/**
 * src/pages/TaskList.jsx
 * Team member column board: each column = one assignee.
 * Mobile: pill switcher to select member. Desktop: all columns.
 *
 * Data sources:
 *   - GET /api/dashboard  → student-linked subtasks (student-related + standalone)
 *   - GET /api/instant-tasks → instant tasks (no student association)
 *
 * Sorting within each member column (open → not-open → done):
 *   open tasks:     sorted by deadline_date ASC (earliest first)
 *   not-open tasks: sorted by deadline_date ASC
 *   done tasks:     unsorted
 *
 * Instant tasks are always open (no dependency chain). They appear in the open
 * bucket, mixed with student subtasks, sorted by deadline_date.
 * Instant tasks are NOT shown on the Dashboard.
 */
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api.js';
import SubtaskRow from '../components/SubtaskRow.jsx';
import AddInstantTaskModal from '../components/AddInstantTaskModal.jsx';

export default function TaskList() {
  const queryClient = useQueryClient();
  const [selectedUser, setSelectedUser] = useState(null);
  const [showAddTask, setShowAddTask] = useState(false);
  const [editingTask, setEditingTask] = useState(null);

  const { data, isLoading: dashLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get('/api/dashboard'),
  });

  const { data: itData, isLoading: itLoading } = useQuery({
    queryKey: ['instant-tasks'],
    queryFn: () => api.get('/api/instant-tasks'),
  });

  const { data: usersData } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.get('/api/users'),
    staleTime: 5 * 60_000,
  });
  const users = usersData?.users ?? [];

  useEffect(() => {
    if (users.length > 0 && !selectedUser) setSelectedUser(users[0].id);
  }, [users]);

  const students = data?.students || [];
  const instantTasks = itData?.tasks || [];
  const isLoading = dashLoading || itLoading;

  // Toggle student subtask (existing path — surgical cache patch via dashboard response)
  const toggleStudentMutation = useMutation({
    mutationFn: ({ subtaskId }) => api.patch(`/api/subtasks/${subtaskId}/toggle`),
    onMutate: async ({ subtaskId, wasCompleted }) => {
      await queryClient.cancelQueries({ queryKey: ['dashboard'] });
      const previousData = queryClient.getQueryData(['dashboard']);
      queryClient.setQueryData(['dashboard'], (old) => {
        if (!old?.students) return old;
        return {
          ...old,
          students: old.students.map((s) => ({
            ...s,
            subtasks: (s.subtasks || []).map((t) =>
              t.id === subtaskId ? { ...t, is_completed: wasCompleted ? 0 : 1 } : t
            ),
          })),
        };
      });
      return { previousData };
    },
    onError: (err, _vars, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(['dashboard'], context.previousData);
      }
      alert(err.message || 'Failed to toggle subtask');
    },
    onSuccess: (resData) => {
      // Surgical patch from toggle response
      queryClient.setQueryData(['dashboard'], (old) => {
        if (!old?.students) return old;
        return {
          ...old,
          students: old.students.map((s) =>
            s.id === resData.student_id ? { ...s, subtasks: resData.student.subtasks } : s
          ),
        };
      });
    },
  });

  // Toggle instant task (simple invalidate — no student cascade needed)
  const toggleInstantMutation = useMutation({
    mutationFn: ({ taskId }) => api.patch(`/api/instant-tasks/${taskId}/toggle`),
    onMutate: async ({ taskId, wasCompleted }) => {
      await queryClient.cancelQueries({ queryKey: ['instant-tasks'] });
      const previousData = queryClient.getQueryData(['instant-tasks']);
      queryClient.setQueryData(['instant-tasks'], (old) => {
        if (!old?.tasks) return old;
        return {
          ...old,
          tasks: old.tasks.map((t) =>
            t.id === taskId ? { ...t, is_completed: wasCompleted ? 0 : 1 } : t
          ),
        };
      });
      return { previousData };
    },
    onError: (err, _vars, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(['instant-tasks'], context.previousData);
      }
      alert(err.message || 'Failed to toggle task');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['instant-tasks'] });
    },
  });

  const deleteInstantMutation = useMutation({
    mutationFn: (taskId) => api.delete(`/api/instant-tasks/${taskId}`),
    onMutate: async (taskId) => {
      await queryClient.cancelQueries({ queryKey: ['instant-tasks'] });
      const previousData = queryClient.getQueryData(['instant-tasks']);
      queryClient.setQueryData(['instant-tasks'], (old) => {
        if (!old?.tasks) return old;
        return {
          ...old,
          tasks: old.tasks.filter((t) => t.id !== taskId),
        };
      });
      return { previousData };
    },
    onError: (err, _vars, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(['instant-tasks'], context.previousData);
      }
      alert(err.message || 'Failed to delete instant task');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['instant-tasks'] });
    },
  });

  function handleToggle(subtaskId, wasCompleted, isInstant) {
    if (isInstant) {
      toggleInstantMutation.mutate({ taskId: subtaskId, wasCompleted });
    } else {
      toggleStudentMutation.mutate({ subtaskId, wasCompleted });
    }
  }

  function handleEditInstant(task) {
    setEditingTask(task);
  }

  function handleDeleteInstant(taskId) {
    if (window.confirm('Are you sure you want to delete this instant task?')) {
      deleteInstantMutation.mutate(taskId);
    }
  }

  // Client-side fallback to compute remaining calendar days if server due_days not yet in cache
  function getDaysRemaining(deadlineDate) {
    if (!deadlineDate) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(deadlineDate + 'T00:00:00');
    return Math.round((target - today) / (1000 * 60 * 60 * 24));
  }

  // Build per-user task list: merge student subtasks + instant tasks
  function tasksForUser(userId) {
    const out = [];
    for (const student of students) {
      for (const sub of student.subtasks || []) {
        if (sub.assigned_user_id === userId) {
          out.push({ ...sub, _student: student, _isInstant: false });
        }
      }
    }
    for (const it of instantTasks) {
      if (it.assigned_user_id === userId) {
        const computedDue = (it.due_days !== undefined && it.due_days !== null)
          ? it.due_days
          : getDaysRemaining(it.deadline_date);
        // Normalize shape to be compatible with SubtaskRow
        out.push({
          ...it,
          _isInstant: true,
          is_open: true,
          is_standalone: 1,
          due_days: computedDue,
          deadline_status: null,
          approximate_due_date: it.approximate_due_date || null,
          approximate_days_remaining: it.approximate_days_remaining !== undefined ? it.approximate_days_remaining : null,
        });
      }
    }
    return out;
  }

  // Unassigned student subtasks (instant tasks always have an assignee — excluded here)
  const unassigned = [];
  for (const student of students) {
    for (const sub of student.subtasks || []) {
      if (!sub.assigned_user_id) unassigned.push({ ...sub, _student: student, _isInstant: false });
    }
  }

  const columns = [
    ...users.map((u) => ({ id: u.id, name: u.name, subtasks: tasksForUser(u.id) })),
    ...(unassigned.length > 0 ? [{ id: '__unassigned', name: 'Unassigned', subtasks: unassigned }] : []),
  ];

  if (isLoading && users.length === 0) {
    return (
      <div className="flex justify-center h-64 items-center text-on-surface-variant dark:text-zinc-500">
        <span className="material-symbols-outlined animate-spin text-[32px]">progress_activity</span>
      </div>
    );
  }

  return (
    <div className="px-4 py-6">
      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <h1 className="text-xl font-semibold text-on-surface dark:text-zinc-100 flex-1">Task List</h1>
        <button
          onClick={() => setShowAddTask(true)}
          className="flex items-center gap-1 text-sm bg-secondary text-on-secondary px-3 py-1.5 rounded-lg hover:bg-secondary/90 transition-colors"
        >
          <span className="material-symbols-outlined text-[16px]">add</span>
          Add Task
        </button>
      </div>

      <AddInstantTaskModal
        isOpen={showAddTask || Boolean(editingTask)}
        initialTask={editingTask}
        onClose={() => {
          setShowAddTask(false);
          setEditingTask(null);
        }}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['instant-tasks'] });
        }}
      />

      {/* Mobile: pill switcher */}
      <div className="md:hidden flex gap-2 overflow-x-auto pb-2 mb-4 scrollbar-hide">
        {columns.map((col) => (
          <button
            key={col.id}
            onClick={() => setSelectedUser(col.id)}
            className={`flex-shrink-0 px-3 py-1 rounded-full text-sm font-medium border transition-colors
              ${selectedUser === col.id
                ? 'bg-secondary text-on-secondary border-secondary'
                : 'border-outline-variant dark:border-zinc-700 text-on-surface-variant dark:text-zinc-400 hover:bg-surface-container dark:hover:bg-zinc-800'}`}
          >
            {col.name}
            <span className="ml-1.5 text-[11px] opacity-70">{col.subtasks.filter((s) => s.is_open && !s.is_completed).length}</span>
          </button>
        ))}
      </div>

      {/* Desktop: multi-column */}
      <div className="hidden md:grid gap-4" style={{ gridTemplateColumns: `repeat(${Math.min(columns.length, 4)}, minmax(0,1fr))` }}>
        {columns.map((col) => (
          <MemberColumn
            key={col.id}
            col={col}
            onToggle={handleToggle}
            onEditInstant={handleEditInstant}
            onDeleteInstant={handleDeleteInstant}
          />
        ))}
      </div>

      {/* Mobile: single column for selected user */}
      <div className="md:hidden">
        {columns.filter((c) => c.id === selectedUser).map((col) => (
          <MemberColumn
            key={col.id}
            col={col}
            onToggle={handleToggle}
            onEditInstant={handleEditInstant}
            onDeleteInstant={handleDeleteInstant}
            mobile
          />
        ))}
      </div>
    </div>
  );
}

// Sort by deadline_date ascending (YYYY-MM-DD string compare is safe)
const byDueDate = (a, b) => (a.deadline_date || '9999-99-99').localeCompare(b.deadline_date || '9999-99-99');

function MemberColumn({ col, onToggle, onEditInstant, onDeleteInstant, mobile = false }) {
  const open = col.subtasks.filter((s) => s.is_open && !s.is_completed).sort(byDueDate);
  const notOpen = col.subtasks.filter((s) => !s.is_open && !s.is_completed).sort(byDueDate);
  const done = col.subtasks.filter((s) => s.is_completed);

  return (
    <div className="rounded-xl border border-outline-variant dark:border-zinc-800 bg-surface-container-lowest dark:bg-zinc-900 overflow-hidden flex flex-col">
      {/* Column header */}
      <div className="px-3 py-2.5 border-b border-outline-variant dark:border-zinc-800 bg-surface-container dark:bg-zinc-800/50 flex items-center gap-2">
        <span className="material-symbols-outlined text-[16px] text-on-surface-variant dark:text-zinc-400">person</span>
        <span className="text-sm font-semibold text-on-surface dark:text-zinc-100 flex-1 truncate">{col.name}</span>
        <span className="text-xs bg-secondary/10 text-secondary rounded-full px-2 py-0.5">{open.length} open</span>
      </div>

      <div className="p-2 space-y-1 flex-1 overflow-y-auto max-h-[600px]">
        {open.map((sub) => (
          <SubtaskCard
            key={sub.id}
            sub={sub}
            onToggle={onToggle}
            onEditInstant={onEditInstant}
            onDeleteInstant={onDeleteInstant}
          />
        ))}
        {notOpen.length > 0 && (
          <>
            <div className="text-[10px] uppercase font-semibold text-on-surface-variant dark:text-zinc-500 px-1 pt-2">Not open yet</div>
            {notOpen.map((sub) => (
              <SubtaskCard
                key={sub.id}
                sub={sub}
                onToggle={onToggle}
                onEditInstant={onEditInstant}
                onDeleteInstant={onDeleteInstant}
                muted
              />
            ))}
          </>
        )}
        {done.length > 0 && (
          <>
            <div className="text-[10px] uppercase font-semibold text-on-surface-variant dark:text-zinc-500 px-1 pt-2">Completed</div>
            {done.map((sub) => (
              <SubtaskCard
                key={sub.id}
                sub={sub}
                onToggle={onToggle}
                onEditInstant={onEditInstant}
                onDeleteInstant={onDeleteInstant}
                muted
              />
            ))}
          </>
        )}
        {col.subtasks.length === 0 && (
          <p className="text-xs text-on-surface-variant italic py-3 text-center">No tasks</p>
        )}
      </div>
    </div>
  );
}

function SubtaskCard({ sub, onToggle, onEditInstant, onDeleteInstant, muted = false }) {
  return (
    <div className={`rounded-lg border px-2 py-1.5 ${muted
      ? 'border-outline-variant/50 dark:border-zinc-800 bg-surface-container-low/50 dark:bg-zinc-900/50'
      : 'border-outline-variant dark:border-zinc-700 bg-surface-container-lowest dark:bg-zinc-800'}`}>
      {/* Student link — hidden for instant tasks which have no student */}
      {!sub._isInstant && sub._student?.name && (
        <Link
          to={`/students/${sub.student_id}`}
          state={{ from: '/tasklist' }}
          className="text-[10px] text-secondary hover:underline block mb-0.5"
        >
          {sub._student.name}
        </Link>
      )}
      {sub._isInstant && (
        <div className="flex items-center justify-between mb-0.5">
          <span className="text-[10px] text-on-surface-variant dark:text-zinc-500 flex items-center gap-0.5">
            <span className="material-symbols-outlined text-[11px]">bolt</span>
            Instant Task
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onEditInstant && onEditInstant(sub)}
              className="text-on-surface-variant dark:text-zinc-400 hover:text-secondary p-0.5 rounded transition-colors"
              title="Edit Instant Task"
              aria-label="Edit Instant Task"
            >
              <span className="material-symbols-outlined text-[14px]">edit</span>
            </button>
            <button
              type="button"
              onClick={() => onDeleteInstant && onDeleteInstant(sub.id)}
              className="text-on-surface-variant dark:text-zinc-400 hover:text-urgency-red p-0.5 rounded transition-colors"
              title="Delete Instant Task"
              aria-label="Delete Instant Task"
            >
              <span className="material-symbols-outlined text-[14px]">delete</span>
            </button>
          </div>
        </div>
      )}
      <SubtaskRow
        subtask={sub}
        onToggle={(id, wasCompleted) => onToggle(id, wasCompleted, sub._isInstant)}
        compact
      />
    </div>
  );
}

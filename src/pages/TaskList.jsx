/**
 * src/pages/TaskList.jsx
 * Team member column board: each column = one assignee.
 * Mobile: pill switcher to select member. Desktop: all columns.
 * Data from GET /api/dashboard.
 */
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api.js';
import SubtaskRow from '../components/SubtaskRow.jsx';

export default function TaskList() {
  const queryClient = useQueryClient();
  const [users, setUsers] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get('/api/dashboard'),
  });

  const students = data?.students || [];

  useEffect(() => {
    api.get('/api/users').then((usersData) => {
      if (usersData) {
        const uList = usersData.users || [];
        setUsers(uList);
        if (uList.length > 0) setSelectedUser(uList[0].id);
      }
    });
  }, []);

  const toggleMutation = useMutation({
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
      // Patch cache surgically from the response — no re-fetch needed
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

  function handleToggle(subtaskId, wasCompleted) {
    toggleMutation.mutate({ subtaskId, wasCompleted });
  }

  // Build per-user subtask map
  function subtasksForUser(userId) {
    const out = [];
    for (const student of students) {
      for (const sub of student.subtasks || []) {
        if (sub.assigned_user_id === userId) {
          out.push({ ...sub, _student: student });
        }
      }
    }
    return out;
  }

  // Unassigned subtasks
  const unassigned = [];
  for (const student of students) {
    for (const sub of student.subtasks || []) {
      if (!sub.assigned_user_id) unassigned.push({ ...sub, _student: student });
    }
  }

  const columns = [
    ...users.map(u => ({ id: u.id, name: u.name, subtasks: subtasksForUser(u.id) })),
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
      <h1 className="text-xl font-semibold text-on-surface dark:text-zinc-100 mb-5">Task List</h1>

      {/* Mobile: pill switcher */}
      <div className="md:hidden flex gap-2 overflow-x-auto pb-2 mb-4 scrollbar-hide">
        {columns.map(col => (
          <button
            key={col.id}
            onClick={() => setSelectedUser(col.id)}
            className={`flex-shrink-0 px-3 py-1 rounded-full text-sm font-medium border transition-colors
              ${selectedUser === col.id
                ? 'bg-secondary text-on-secondary border-secondary'
                : 'border-outline-variant dark:border-zinc-700 text-on-surface-variant dark:text-zinc-400 hover:bg-surface-container dark:hover:bg-zinc-800'}`}
          >
            {col.name}
            <span className="ml-1.5 text-[11px] opacity-70">{col.subtasks.filter(s => s.is_open && !s.is_completed).length}</span>
          </button>
        ))}
      </div>

      {/* Desktop: multi-column */}
      <div className="hidden md:grid gap-4" style={{ gridTemplateColumns: `repeat(${Math.min(columns.length, 4)}, minmax(0,1fr))` }}>
        {columns.map(col => (
          <MemberColumn key={col.id} col={col} onToggle={handleToggle} />
        ))}
      </div>

      {/* Mobile: single column for selected user */}
      <div className="md:hidden">
        {columns.filter(c => c.id === selectedUser).map(col => (
          <MemberColumn key={col.id} col={col} onToggle={handleToggle} mobile />
        ))}
      </div>
    </div>
  );
}

function MemberColumn({ col, onToggle, mobile = false }) {
  const open = col.subtasks.filter(s => s.is_open && !s.is_completed);
  const notOpen = col.subtasks.filter(s => !s.is_open && !s.is_completed);
  const done = col.subtasks.filter(s => s.is_completed);

  return (
    <div className="rounded-xl border border-outline-variant dark:border-zinc-800 bg-surface-container-lowest dark:bg-zinc-900 overflow-hidden flex flex-col">
      {/* Column header */}
      <div className="px-3 py-2.5 border-b border-outline-variant dark:border-zinc-800 bg-surface-container dark:bg-zinc-800/50 flex items-center gap-2">
        <span className="material-symbols-outlined text-[16px] text-on-surface-variant dark:text-zinc-400">person</span>
        <span className="text-sm font-semibold text-on-surface dark:text-zinc-100 flex-1 truncate">{col.name}</span>
        <span className="text-xs bg-secondary/10 text-secondary rounded-full px-2 py-0.5">{open.length} open</span>
      </div>

      <div className="p-2 space-y-1 flex-1 overflow-y-auto max-h-[600px]">
        {open.map(sub => (
          <SubtaskCard key={sub.id} sub={sub} onToggle={onToggle} />
        ))}
        {notOpen.length > 0 && (
          <>
            <div className="text-[10px] uppercase font-semibold text-on-surface-variant dark:text-zinc-500 px-1 pt-2">Not open yet</div>
            {notOpen.map(sub => <SubtaskCard key={sub.id} sub={sub} onToggle={onToggle} muted />)}
          </>
        )}
        {done.length > 0 && (
          <>
            <div className="text-[10px] uppercase font-semibold text-on-surface-variant dark:text-zinc-500 px-1 pt-2">Completed</div>
            {done.map(sub => <SubtaskCard key={sub.id} sub={sub} onToggle={onToggle} muted />)}
          </>
        )}
        {col.subtasks.length === 0 && (
          <p className="text-xs text-on-surface-variant italic py-3 text-center">No tasks</p>
        )}
      </div>
    </div>
  );
}

function SubtaskCard({ sub, onToggle, muted = false }) {
  return (
    <div className={`rounded-lg border px-2 py-1.5 ${muted
      ? 'border-outline-variant/50 dark:border-zinc-800 bg-surface-container-low/50 dark:bg-zinc-900/50'
      : 'border-outline-variant dark:border-zinc-700 bg-surface-container-lowest dark:bg-zinc-800'}`}>
      <Link
        to={`/students/${sub.student_id}`}
        state={{ from: '/tasklist' }}
        className="text-[10px] text-secondary hover:underline block mb-0.5"
      >
        {sub._student?.name}
      </Link>
      <SubtaskRow subtask={sub} onToggle={onToggle} compact />
    </div>
  );
}

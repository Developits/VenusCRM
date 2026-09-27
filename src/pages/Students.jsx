/**
 * src/pages/Students.jsx
 * Flat student list with "Add Student" button.
 * GET /api/students (no list endpoint — we re-use dashboard data or a direct fetch)
 * POST /api/students to create.
 */
import { useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api.js';
import AddStudentModal from '../components/AddStudentModal.jsx';
import EditStudentModal from '../components/EditStudentModal.jsx';

export default function Students() {
  const { user } = useOutletContext() || {};
  const queryClient = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const navigate = useNavigate();

  const { data, isLoading: loading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get('/api/dashboard'),
  });

  const students = data?.students || [];

  // academic_year and newAcademicYear handled in AddStudentModal
  function handleStudentAdded(data, isCustom) {
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    if (data?.student) {
      if (isCustom) {
        navigate(`/students/${data.student.id}`, { state: { from: '/students', openEdit: true } });
      } else {
        navigate(`/students/${data.student.id}`, { state: { from: '/students' } });
      }
    }
  }

  async function handleDelete(e, id, name) {
    e.preventDefault();
    e.stopPropagation();
    if (confirm(`Delete student "${name}"?`)) {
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
      } catch (err) {
        alert(err.message);
      }
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <div className="flex items-center gap-3 mb-6">
        <h1 className="text-xl font-semibold text-on-surface dark:text-zinc-100 flex-1">Students</h1>
        <button
          onClick={() => setShowAdd(true)}
          className="flex items-center gap-1 text-sm bg-secondary text-on-secondary px-3 py-1.5 rounded-lg hover:bg-secondary/90 transition-colors"
        >
          <span className="material-symbols-outlined text-[16px]">add</span>
          Add Student
        </button>
      </div>

      {/* Add Modal */}
      <AddStudentModal
        isOpen={showAdd}
        onClose={() => setShowAdd(false)}
        onSuccess={handleStudentAdded}
        from="/students"
      />

      {loading ? (
        <div className="flex justify-center h-40 items-center text-on-surface-variant dark:text-zinc-500">
          <span className="material-symbols-outlined animate-spin text-[32px]">progress_activity</span>
        </div>
      ) : students.length === 0 ? (
        <div className="text-center py-20 text-on-surface-variant dark:text-zinc-500">
          <span className="material-symbols-outlined text-[48px]">school</span>
          <p className="text-sm mt-2">No students yet.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-outline-variant dark:border-zinc-800 overflow-hidden bg-surface-container-lowest dark:bg-zinc-900 divide-y divide-outline-variant dark:divide-zinc-800">
          {students.map(s => (
            <Link
              key={s.id}
              to={`/students/${s.id}`}
              state={{ from: '/students' }}
              className="flex items-center gap-3 px-4 py-3 hover:bg-surface-container dark:hover:bg-zinc-800 transition-colors group"
            >
              <span className="material-symbols-outlined text-[20px] text-on-surface-variant dark:text-zinc-500 group-hover:text-secondary transition-colors">school</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-on-surface dark:text-zinc-100 group-hover:text-secondary transition-colors">{s.name}</p>
                <div className="flex items-center gap-2 text-xs text-on-surface-variant dark:text-zinc-500 truncate">
                  {s.template_name ? (
                    <span>{s.template_name}</span>
                  ) : (
                    <span className="text-urgency-yellow italic">No workflow assigned</span>
                  )}
                  {s.academic_year && <span>• Intake {s.academic_year}</span>}
                </div>
              </div>
              <div className="text-xs text-on-surface-variant dark:text-zinc-500 text-right">
                <span className={`font-medium ${
                  (s.subtasks || []).filter(t => t.is_open && !t.is_completed).length > 0
                    ? 'text-secondary'
                    : 'text-on-surface-variant dark:text-zinc-500'
                }`}>
                  {(s.subtasks || []).filter(t => t.is_open && !t.is_completed).length} active
                </span>
                <span className="text-on-surface-variant dark:text-zinc-600"> / {(s.subtasks || []).length} total</span>
              </div>
              {user?.role === 'admin' && (
                <button
                  type="button"
                  onClick={e => {
                    e.preventDefault();
                    e.stopPropagation();
                    setEditingStudent(s);
                  }}
                  className="p-1 text-on-surface-variant dark:text-zinc-500 hover:text-secondary transition-colors rounded"
                  title="Edit student name"
                  aria-label="Edit student name"
                >
                  <span className="material-symbols-outlined text-[18px]">edit</span>
                </button>
              )}
              <button
                type="button"
                onClick={e => handleDelete(e, s.id, s.name)}
                className="p-1 text-on-surface-variant dark:text-zinc-500 hover:text-urgency-red transition-colors rounded"
                title="Delete student"
              >
                <span className="material-symbols-outlined text-[18px]">delete</span>
              </button>
              <span className="material-symbols-outlined text-[16px] text-on-surface-variant dark:text-zinc-600">chevron_right</span>
            </Link>
          ))}
        </div>
      )}

      {/* Edit Modal */}
      {editingStudent && (
        <EditStudentModal
          isOpen={Boolean(editingStudent)}
          onClose={() => setEditingStudent(null)}
          student={editingStudent}
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ['dashboard'] });
          }}
        />
      )}
    </div>
  );
}

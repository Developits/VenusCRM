import assert from 'node:assert/strict';
import { onRequestPatch as toggleSubtask } from './functions/api/subtasks/[id]/toggle.js';
import { signJwt, createAuthCookie } from './functions/_shared/auth.js';

console.log('Running lock unopened subtasks verification...');

// Mock authenticated user (member role)
const TEST_SECRET = 'test_jwt_secret_for_local_test_suite_only';
const memberToken = await signJwt({ sub: 'usrTanver001', name: 'Tanver', role: 'member' }, TEST_SECRET);
const memberCookie = createAuthCookie(memberToken);

// In-memory mock store
const studentTasksStore = [
  { id: 'st_task_1', student_id: 'std_nahid_1', name: 'Pre-enrollment', is_completed: 0, completed_at: null },
];

const studentSubtasksStore = [
  {
    id: 'sub_step_1',
    student_id: 'std_nahid_1',
    student_task_id: 'st_task_1',
    name: 'Universitaly Application',
    is_completed: 0,
    completed_at: null,
    dependency_type: 'none',
    dependency_task_id: null,
    dependency_subtask_id: null,
    opening_date: null,
    deadline_date: '2026-10-15',
    position: 1,
    assigned_user_id: 'usrTanver001',
    duration_days: 2,
    computed_is_open: 1,
    computed_due_days: 10,
  },
  {
    id: 'sub_step_2',
    student_id: 'std_nahid_1',
    student_task_id: 'st_task_1',
    name: 'Submit Summary to Embassy',
    is_completed: 0,
    completed_at: null,
    dependency_type: 'subtask',
    dependency_task_id: null,
    dependency_subtask_id: 'sub_step_1', // Depends on sub_step_1!
    opening_date: null,
    deadline_date: '2026-10-25',
    position: 2,
    assigned_user_id: 'usrTanver001',
    duration_days: 3,
    computed_is_open: 0,
    computed_due_days: 20,
  },
  {
    id: 'sub_future_date',
    student_id: 'std_nahid_1',
    student_task_id: null,
    name: 'Future Scholarship Call',
    is_completed: 0,
    completed_at: null,
    is_standalone: 1,
    dependency_type: 'date',
    dependency_task_id: null,
    dependency_subtask_id: null,
    opening_date: '2099-01-01', // Future date!
    deadline_date: '2099-02-01',
    position: 3,
    assigned_user_id: 'usrTanver001',
    duration_days: 5,
    computed_is_open: 0,
    computed_due_days: 999,
  },
];

function createMockDb() {
  const makeOps = (sql, boundArgs = []) => ({
    bind: (...args) => makeOps(sql, args),
    first: async () => {
      const args = boundArgs;
      const normSql = sql.replace(/\s+/g, ' ');

      if (normSql.includes('SELECT * FROM student_subtasks WHERE id = ?')) {
        const [targetId] = args;
        return studentSubtasksStore.find((s) => s.id === targetId) || null;
      }
      if (normSql.includes('SELECT ss.*, u.name as assignee_name FROM student_subtasks ss') && normSql.includes('WHERE ss.id = ?')) {
        const [targetId] = args;
        const sub = studentSubtasksStore.find((s) => s.id === targetId);
        return sub ? { ...sub, assignee_name: 'Tanver' } : null;
      }
      if (normSql.includes('SELECT id, name FROM student_subtasks WHERE dependency_subtask_id = ? AND is_completed = 1')) {
        const [targetId] = args;
        const dep = studentSubtasksStore.find((s) => s.dependency_subtask_id === targetId && s.is_completed === 1);
        return dep ? { id: dep.id, name: dep.name } : null;
      }
      if (normSql.includes('SELECT * FROM student_tasks WHERE id = ?')) {
        const [targetId] = args;
        return studentTasksStore.find((t) => t.id === targetId) || null;
      }
      return null;
    },
    all: async () => {
      const args = boundArgs;
      const normSql = sql.replace(/\s+/g, ' ');

      if (normSql.includes('FROM student_tasks WHERE student_id = ?')) {
        const [studentId] = args;
        return { results: studentTasksStore.filter((t) => t.student_id === studentId) };
      }
      if (normSql.includes('FROM student_subtasks') && normSql.includes('WHERE student_id = ?')) {
        const [studentId] = args;
        return { results: studentSubtasksStore.filter((s) => s.student_id === studentId) };
      }
      if (normSql.includes('FROM student_subtasks WHERE student_task_id = ?')) {
        const [taskId] = args;
        return { results: studentSubtasksStore.filter((s) => s.student_task_id === taskId) };
      }
      return { results: [] };
    },
    run: async () => {
      const args = boundArgs;
      const normSql = sql.replace(/\s+/g, ' ');
      if (normSql.includes('UPDATE student_subtasks SET is_completed = ?')) {
        const [newStatus, completedAt, subtaskId] = args;
        const sub = studentSubtasksStore.find((s) => s.id === subtaskId);
        if (sub) {
          sub.is_completed = newStatus;
          sub.completed_at = completedAt;
        }
      }
      if (normSql.includes('UPDATE student_tasks SET is_completed = ?')) {
        const [newStatus, completedAt, taskId] = args;
        const task = studentTasksStore.find((t) => t.id === taskId);
        if (task) {
          task.is_completed = newStatus;
          task.completed_at = completedAt;
        }
      }
      return { success: true };
    },
  });

  return {
    prepare: (sql) => makeOps(sql),
    batch: async (statements) => {
      for (const stmt of statements) {
        await stmt.run();
      }
      return [];
    },
  };
}

const mockDb = createMockDb();
const mockEnv = {
  DB: mockDb,
  AGENCY_TIMEZONE: 'Europe/Rome',
  JWT_SECRET: TEST_SECRET,
};

// Test 1: Attempting to complete sub_step_2 when sub_step_1 is not completed must fail with 409
{
  const req = new Request('http://localhost/api/subtasks/sub_step_2/toggle', {
    method: 'PATCH',
    headers: {
      Cookie: memberCookie,
    },
  });

  const res = await toggleSubtask({
    request: req,
    env: mockEnv,
    params: { id: 'sub_step_2' },
  });

  assert.equal(res.status, 409, 'Completing unopened subtask with unsatisfied subtask prerequisite must return 409');
  const data = await res.json();
  assert.equal(data.success, false);
  assert.match(data.error, /not open yet/i);
}

// Test 2: Attempting to complete sub_future_date (future opening date) must fail with 409
{
  const req = new Request('http://localhost/api/subtasks/sub_future_date/toggle', {
    method: 'PATCH',
    headers: {
      Cookie: memberCookie,
    },
  });

  const res = await toggleSubtask({
    request: req,
    env: mockEnv,
    params: { id: 'sub_future_date' },
  });

  assert.equal(res.status, 409, 'Completing subtask with future opening_date must return 409');
  const data = await res.json();
  assert.equal(data.success, false);
  assert.match(data.error, /not open yet/i);
}

// Test 3: Complete sub_step_1 (which is open) -> succeeds with 200
{
  const req = new Request('http://localhost/api/subtasks/sub_step_1/toggle', {
    method: 'PATCH',
    headers: {
      Cookie: memberCookie,
    },
  });

  const res = await toggleSubtask({
    request: req,
    env: mockEnv,
    params: { id: 'sub_step_1' },
  });

  assert.equal(res.status, 200, 'Completing open sub_step_1 must return 200');
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(studentSubtasksStore.find((s) => s.id === 'sub_step_1').is_completed, 1);
}

// Test 4: Now that sub_step_1 is completed, sub_step_2 is open -> completing it succeeds with 200
{
  const req = new Request('http://localhost/api/subtasks/sub_step_2/toggle', {
    method: 'PATCH',
    headers: {
      Cookie: memberCookie,
    },
  });

  const res = await toggleSubtask({
    request: req,
    env: mockEnv,
    params: { id: 'sub_step_2' },
  });

  assert.equal(res.status, 200, 'Completing sub_step_2 after prerequisite completed must return 200');
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(studentSubtasksStore.find((s) => s.id === 'sub_step_2').is_completed, 1);
}

// Test 5: Attempting to uncheck sub_step_1 when sub_step_2 is completed must fail with 409
{
  const req = new Request('http://localhost/api/subtasks/sub_step_1/toggle', {
    method: 'PATCH',
    headers: {
      Cookie: memberCookie,
    },
  });

  const res = await toggleSubtask({
    request: req,
    env: mockEnv,
    params: { id: 'sub_step_1' },
  });

  assert.equal(res.status, 409, 'Unchecking prerequisite subtask when dependent is completed must return 409');
}

// Test 6: Unchecking sub_step_2 succeeds with 200
{
  const req = new Request('http://localhost/api/subtasks/sub_step_2/toggle', {
    method: 'PATCH',
    headers: {
      Cookie: memberCookie,
    },
  });

  const res = await toggleSubtask({
    request: req,
    env: mockEnv,
    params: { id: 'sub_step_2' },
  });

  assert.equal(res.status, 200, 'Unchecking sub_step_2 must return 200');
  assert.equal(studentSubtasksStore.find((s) => s.id === 'sub_step_2').is_completed, 0);
}

// Test 7: Now sub_step_1 can also be unchecked
{
  const req = new Request('http://localhost/api/subtasks/sub_step_1/toggle', {
    method: 'PATCH',
    headers: {
      Cookie: memberCookie,
    },
  });

  const res = await toggleSubtask({
    request: req,
    env: mockEnv,
    params: { id: 'sub_step_1' },
  });

  assert.equal(res.status, 200, 'Unchecking sub_step_1 now succeeds with 200');
  assert.equal(studentSubtasksStore.find((s) => s.id === 'sub_step_1').is_completed, 0);
}

console.log('All lock unopened subtasks checks passed successfully!');

import assert from 'node:assert/strict';
import { onRequestPost as postInstantTask, onRequestGet as getInstantTasks } from './functions/api/instant-tasks/index.js';
import { onRequestPatch as toggleInstantTask } from './functions/api/instant-tasks/[id]/toggle.js';
import { signJwt, createAuthCookie } from './functions/_shared/auth.js';

console.log('Running instant tasks automated self-check...');

// Mock authenticated user (member role)
const TEST_JWT_SECRET = 'venus_crm_test_jwt_secret_key_32_bytes_min_2026';
const memberToken = await signJwt({ sub: 'usrTanver001', name: 'Tanver', role: 'member' }, TEST_JWT_SECRET);
const memberCookie = createAuthCookie(memberToken);

// In-memory mock store
const usersStore = [
  { id: 'usrTanver001', name: 'Tanver', role: 'member' },
  { id: 'usrNahid0001', name: 'Nahid', role: 'member' },
];
const instantTasksStore = [];

function createMockDb() {
  const makeOps = (sql, boundArgs = []) => ({
    bind: (...args) => makeOps(sql, args),
    first: async () => {
      const args = boundArgs;
      const normSql = sql.replace(/\s+/g, ' ');
      if (normSql.includes('SELECT id FROM users WHERE id = ?')) {
        const [targetId] = args;
        return usersStore.find((u) => u.id === targetId) || null;
      }
      if (normSql.includes('FROM instant_tasks it') && normSql.includes('WHERE it.id = ?')) {
        const [targetId] = args;
        const task = instantTasksStore.find((t) => t.id === targetId);
        if (!task) return null;
        const user = usersStore.find((u) => u.id === task.assigned_user_id);
        return { ...task, assignee_name: user?.name || null };
      }
      if (normSql.includes('SELECT * FROM instant_tasks WHERE id = ?')) {
        const [targetId] = args;
        return instantTasksStore.find((t) => t.id === targetId) || null;
      }
      return null;
    },
    all: async () => {
      const normSql = sql.replace(/\s+/g, ' ');
      if (normSql.includes('FROM instant_tasks it')) {
        const results = instantTasksStore.map((t) => {
          const u = usersStore.find((user) => user.id === t.assigned_user_id);
          return { ...t, assignee_name: u?.name || null };
        });
        return { results };
      }
      return { results: [] };
    },
    run: async () => {
      const args = boundArgs;
      const normSql = sql.replace(/\s+/g, ' ');
      if (normSql.includes('INSERT INTO instant_tasks')) {
        const [id, name, description, priority, assigned_user_id, duration_days, start_date, deadline_date, created_by] = args;
        assert.notEqual(created_by, undefined, "created_by must not be undefined");
        assert.equal(created_by, 'usrTanver001', "created_by should match authenticated user ID");
        const task = {
          id,
          name,
          description,
          priority,
          assigned_user_id,
          duration_days,
          start_date,
          deadline_date,
          created_by,
          is_completed: 0,
          completed_at: null,
        };
        instantTasksStore.push(task);
        return { success: true };
      }
      if (normSql.includes('UPDATE instant_tasks SET is_completed = ?')) {
        const [newStatus, completedAt, taskId] = args;
        const task = instantTasksStore.find((t) => t.id === taskId);
        if (task) {
          task.is_completed = newStatus;
          task.completed_at = completedAt;
        }
        return { success: true };
      }
      return { success: true };
    },
  });

  return {
    prepare: (sql) => makeOps(sql),
  };
}

const mockDb = createMockDb();

// 1. POST /api/instant-tasks without auth -> 401
const unauthReq = new Request('http://localhost/api/instant-tasks', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: 'Task', assigned_user_id: 'usrTanver001' }),
});
const unauthRes = await postInstantTask({ request: unauthReq, env: { DB: mockDb, JWT_SECRET: TEST_JWT_SECRET } });
assert.equal(unauthRes.status, 401, 'Unauthenticated request should return 401');

// 2. POST /api/instant-tasks with valid payload -> 201 Created
const createReq = new Request('http://localhost/api/instant-tasks', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Cookie: memberCookie },
  body: JSON.stringify({
    name: 'Collect Visa Apostille Docs',
    description: 'Ensure all copies notarized',
    assigned_user_id: 'usrTanver001',
    duration_days: 3,
    priority: 'red',
  }),
});
const createRes = await postInstantTask({ request: createReq, env: { DB: mockDb, JWT_SECRET: TEST_JWT_SECRET } });
assert.equal(createRes.status, 201, 'Instant task creation should return 201');
const createData = await createRes.json();
assert.equal(createData.success, true);
assert.equal(createData.data.task.name, 'Collect Visa Apostille Docs');
assert.equal(createData.data.task.created_by, 'usrTanver001');
assert.equal(createData.data.task.assignee_name, 'Tanver');

// 3. GET /api/instant-tasks -> 200 list
const listReq = new Request('http://localhost/api/instant-tasks', {
  headers: { Cookie: memberCookie },
});
const listRes = await getInstantTasks({ request: listReq, env: { DB: mockDb, JWT_SECRET: TEST_JWT_SECRET } });
assert.equal(listRes.status, 200, 'Listing instant tasks should return 200');
const listData = await listRes.json();
assert.equal(listData.data.tasks.length, 1);
assert.equal(listData.data.tasks[0].id, createData.data.task.id);

// 4. PATCH /api/instant-tasks/:id/toggle -> mark completed
const toggleReq = new Request(`http://localhost/api/instant-tasks/${createData.data.task.id}/toggle`, {
  method: 'PATCH',
  headers: { Cookie: memberCookie },
});
const toggleRes = await toggleInstantTask({
  request: toggleReq,
  params: { id: createData.data.task.id },
  env: { DB: mockDb, JWT_SECRET: TEST_JWT_SECRET },
});
assert.equal(toggleRes.status, 200, 'Toggling instant task should return 200');
const toggleData = await toggleRes.json();
assert.equal(toggleData.data.task.is_completed, 1);

console.log('All instant task checks passed successfully!');

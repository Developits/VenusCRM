import assert from 'node:assert/strict';
import { buildHeaders, jsonSuccess, jsonError } from './functions/_shared/db.js';
import { onRequestGet as getDashboard } from './functions/api/dashboard.js';
import { onRequestPost as postStudent } from './functions/api/students/index.js';
import { signJwt, createAuthCookie } from './functions/_shared/auth.js';
import { api } from './src/api.js';

const TEST_JWT_SECRET = 'venus_crm_test_jwt_secret_key_32_bytes_min_2026';

console.log('Running comprehensive cache headers and student lifecycle verification...');

// 1. Check buildHeaders default Cache-Control, Pragma, and Expires
const defaultHeaders = buildHeaders();
assert.equal(
  defaultHeaders.get('Cache-Control'),
  'no-store, no-cache, must-revalidate',
  'buildHeaders should default to no-store, no-cache, must-revalidate'
);
assert.equal(
  defaultHeaders.get('Pragma'),
  null,
  'buildHeaders should default to no Pragma header'
);
assert.equal(
  defaultHeaders.get('Expires'),
  null,
  'buildHeaders should default to no Expires header'
);
assert.equal(
  defaultHeaders.get('Content-Type'),
  'application/json',
  'buildHeaders should retain application/json'
);

// 2. Check buildHeaders with custom overrides preserved if explicitly passed
const customHeaders = buildHeaders({
  'Cache-Control': 'public, max-age=3600',
  'Pragma': 'custom-pragma',
  'Expires': 'Wed, 21 Oct 2026 07:28:00 GMT',
});
assert.equal(
  customHeaders.get('Cache-Control'),
  'public, max-age=3600',
  'buildHeaders should allow explicit Cache-Control overrides'
);
assert.equal(
  customHeaders.get('Pragma'),
  'custom-pragma',
  'buildHeaders should allow explicit Pragma overrides'
);
assert.equal(
  customHeaders.get('Expires'),
  'Wed, 21 Oct 2026 07:28:00 GMT',
  'buildHeaders should allow explicit Expires overrides'
);

// 3. Check jsonSuccess and jsonError include no-store Cache-Control, Pragma, and Expires
const successRes = jsonSuccess({ ok: true });
assert.equal(
  successRes.headers.get('Cache-Control'),
  'no-store, no-cache, must-revalidate',
  'jsonSuccess should have no-store Cache-Control'
);
assert.equal(
  successRes.headers.get('Pragma'),
  null,
  'jsonSuccess should not have Pragma'
);
assert.equal(
  successRes.headers.get('Expires'),
  null,
  'jsonSuccess should not have Expires'
);

const errorRes = jsonError('bad request', 400);
assert.equal(
  errorRes.headers.get('Cache-Control'),
  'no-store, no-cache, must-revalidate',
  'jsonError should have no-store Cache-Control'
);
assert.equal(
  errorRes.headers.get('Pragma'),
  null,
  'jsonError should not have Pragma'
);
assert.equal(
  errorRes.headers.get('Expires'),
  null,
  'jsonError should not have Expires'
);

// 4. Check dashboard onRequestGet returns no-store (and NOT max-age=60)
const testToken = await signJwt({ sub: 'user-1', name: 'Admin', role: 'admin' }, TEST_JWT_SECRET);
const authCookie = createAuthCookie(testToken);

const emptyReq = new Request('http://localhost/api/dashboard', {
  headers: { Cookie: authCookie },
});
const emptyRes = await getDashboard({
  request: emptyReq,
  env: {
    JWT_SECRET: TEST_JWT_SECRET,
    AGENCY_TIMEZONE: 'Europe/Rome',
    DB: {
      prepare: () => ({
        bind: () => ({
          all: async () => ({ results: [] }),
        }),
      }),
    },
  },
});

assert.equal(
  emptyRes.headers.get('Cache-Control'),
  'no-store, no-cache, must-revalidate',
  'empty dashboard response must have no-store Cache-Control and NOT max-age=60'
);
assert.equal(
  emptyRes.headers.get('Pragma'),
  null,
  'empty dashboard response should not have Pragma'
);
assert.equal(
  emptyRes.headers.get('Expires'),
  null,
  'empty dashboard response should not have Expires'
);

// Test populated results branch
const populatedReq = new Request('http://localhost/api/dashboard', {
  headers: { Cookie: authCookie },
});
const populatedRes = await getDashboard({
  request: populatedReq,
  env: {
    JWT_SECRET: TEST_JWT_SECRET,
    AGENCY_TIMEZONE: 'Europe/Rome',
    DB: {
      prepare: (sql) => ({
        bind: (...args) => ({
          all: async () => {
            if (sql.includes('CASE')) {
              return { results: [{ id: 's1', tier: 1, min_due: 5, earliest_open: '2026-10-01', name: 'Alice' }] };
            }
            return {
              results: [
                {
                  student_id: 's1',
                  student_name: 'Alice',
                  template_id: null,
                  academic_year: 2026,
                  student_created_at: '2026-09-01',
                  student_updated_at: '2026-09-01',
                  template_name: null,
                  student_task_id: null,
                  task_name: null,
                  task_position: null,
                  task_is_completed: null,
                  task_completed_at: null,
                  subtask_id: null,
                },
              ],
            };
          },
        }),
      }),
    },
  },
});

assert.equal(
  populatedRes.headers.get('Cache-Control'),
  'no-store, no-cache, must-revalidate',
  'populated dashboard response must have no-store Cache-Control and NOT max-age=60'
);

// 5. Check client api.js uses cache: 'no-store' and Cache-Control/Pragma headers in fetch
let fetchOptionsPassed = null;
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  fetchOptionsPassed = opts;
  return new Response(JSON.stringify({ success: true, data: { status: 'ok' } }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};

try {
  await api.get('/api/dashboard');
  assert.ok(fetchOptionsPassed, 'fetch should have been called');
  assert.equal(
    fetchOptionsPassed.cache,
    'no-store',
    'api.js request should explicitly specify cache: no-store'
  );
  assert.equal(
    fetchOptionsPassed.headers?.['Cache-Control'],
    undefined,
    'api.js request should not specify Cache-Control header'
  );
  assert.equal(
    fetchOptionsPassed.headers?.['Pragma'],
    undefined,
    'api.js request should not specify Pragma header'
  );
} finally {
  globalThis.fetch = originalFetch;
}

// 6. Check student creation with template invokes updateComputedColumns
let batchCalledWith = [];
let updateComputedCalled = false;

const mockDb = {
  prepare: (sql) => ({
    bind: (...args) => ({
      _sql: sql,
      first: async () => {
        if (sql.includes('SELECT id FROM templates')) {
          return { id: 'tmpl-1' };
        }
        if (sql.includes('SELECT * FROM students')) {
          return { id: args[0], name: 'Bob', template_id: 'tmpl-1' };
        }
        return null;
      },
      all: async () => {
        if (sql.includes('FROM template_subtasks')) {
          return {
            results: [
              {
                id: 'ts1',
                template_task_id: 'tt1',
                name: 'Subtask 1',
                priority: 'green',
                duration_days: 1,
                dependency_type: 'none',
                position: 1,
              },
            ],
          };
        }
        if (sql.includes('FROM template_tasks')) {
          return { results: [{ id: 'tt1', name: 'Stage 1', position: 1 }] };
        }
        if (sql.includes('FROM student_tasks')) {
          return { results: [{ id: 'st1', is_completed: 0 }] };
        }
        if (sql.includes('FROM student_subtasks')) {
          return {
            results: [
              {
                id: 'ss1',
                student_id: 'student-new',
                dependency_type: 'none',
                deadline_date: '2026-12-31',
                duration_days: 1,
                is_completed: 0,
              },
            ],
          };
        }
        return { results: [] };
      },
      run: async () => ({ success: true }),
    }),
  }),
  batch: async (statements) => {
    batchCalledWith = statements;
    if (statements.some(s => s._sql && s._sql.includes('computed_is_open'))) {
      updateComputedCalled = true;
    }
    return [];
  },
};

const createStudentReq = new Request('http://localhost/api/students', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Cookie: authCookie,
  },
  body: JSON.stringify({
    name: 'Bob',
    template_id: 'tmpl-1',
    academic_year: 2026,
  }),
});

const createRes = await postStudent({
  request: createStudentReq,
  env: {
    JWT_SECRET: TEST_JWT_SECRET,
    AGENCY_TIMEZONE: 'Europe/Rome',
    DB: mockDb,
  },
});

assert.equal(createRes.status, 201, 'Student creation should succeed with 201');
assert.ok(
  updateComputedCalled,
  'Creating a student with a template must trigger updateComputedColumns to store computed_is_open and computed_due_days'
);

console.log('All cache and lifecycle verification checks passed successfully!');

import assert from 'node:assert/strict';
import { onRequestPost as postStudent } from './functions/api/students/index.js';
import { onRequestPatch as patchStudent } from './functions/api/students/[id].js';
import { signJwt, createAuthCookie } from './functions/_shared/auth.js';

console.log('Running student name uniqueness and edit verification...');

const TEST_JWT_SECRET = 'venus_crm_test_jwt_secret_key_32_bytes_min_2026';

const adminToken = await signJwt({ sub: 'user-admin', name: 'Admin', role: 'admin' }, TEST_JWT_SECRET);
const adminCookie = createAuthCookie(adminToken);

const memberToken = await signJwt({ sub: 'user-member', name: 'Member', role: 'member' }, TEST_JWT_SECRET);
const memberCookie = createAuthCookie(memberToken);

// In-memory student store for testing
const students = [
  { id: 's1', name: 'Alice Smith', template_id: null, academic_year: 2026 },
  { id: 's2', name: 'Bob Jones', template_id: null, academic_year: 2026 },
];

function createMockDb(store) {
  return {
    prepare: (sql) => ({
      bind: (...args) => ({
        first: async () => {
          if (sql.includes('SELECT id FROM students WHERE name = ? COLLATE NOCASE AND id != ?')) {
            const [targetName, excludeId] = args;
            const found = store.find(
              (s) => s.id !== excludeId && s.name.toLowerCase() === targetName.toLowerCase()
            );
            return found ? { id: found.id } : null;
          }
          if (sql.includes('SELECT id FROM students WHERE name = ? COLLATE NOCASE')) {
            const [targetName] = args;
            const found = store.find((s) => s.name.toLowerCase() === targetName.toLowerCase());
            return found ? { id: found.id } : null;
          }
          if (sql.includes('SELECT id FROM students WHERE id = ?')) {
            const [studentId] = args;
            const found = store.find((s) => s.id === studentId);
            return found ? { id: found.id } : null;
          }
          if (sql.includes('SELECT * FROM students WHERE id = ?')) {
            const [studentId] = args;
            return store.find((s) => s.id === studentId) || null;
          }
          return null;
        },
        run: async () => {
          if (sql.includes('UPDATE students SET name = ?')) {
            const [newName, studentId] = args;
            const target = store.find((s) => s.id === studentId);
            if (target) target.name = newName;
            return { success: true };
          }
          if (sql.includes('INSERT INTO students')) {
            const [id, name, academicYear] = args;
            store.push({ id, name, academic_year: academicYear });
            return { success: true };
          }
          return { success: true };
        },
      }),
    }),
  };
}

const mockDb = createMockDb(students);

// 1. POST /api/students — duplicate name should return 409
const dupPostReq = new Request('http://localhost/api/students', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
  body: JSON.stringify({ name: 'alice smith' }),
});
const dupPostRes = await postStudent({
  request: dupPostReq,
  env: { DB: mockDb, JWT_SECRET: TEST_JWT_SECRET },
});
assert.equal(dupPostRes.status, 409, 'Duplicate student name on POST should return 409 Conflict');
const dupPostData = await dupPostRes.json();
assert.equal(dupPostData.error, 'A student with this name already exists');

// 2. PATCH /api/students/:id — non-admin role should return 403
const memberPatchReq = new Request('http://localhost/api/students/s1', {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json', Cookie: memberCookie },
  body: JSON.stringify({ name: 'Alice Renamed' }),
});
const memberPatchRes = await patchStudent({
  request: memberPatchReq,
  params: { id: 's1' },
  env: { DB: mockDb, JWT_SECRET: TEST_JWT_SECRET },
});
assert.equal(memberPatchRes.status, 403, 'Member user should receive 403 Forbidden on PATCH');

// 3. PATCH /api/students/:id — duplicate name conflict with another student should return 409
const dupPatchReq = new Request('http://localhost/api/students/s1', {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
  body: JSON.stringify({ name: 'bob jones' }),
});
const dupPatchRes = await patchStudent({
  request: dupPatchReq,
  params: { id: 's1' },
  env: { DB: mockDb, JWT_SECRET: TEST_JWT_SECRET },
});
assert.equal(dupPatchRes.status, 409, 'Duplicate student name on PATCH should return 409 Conflict');
const dupPatchData = await dupPatchRes.json();
assert.equal(dupPatchData.error, 'A student with this name already exists');

// 4. PATCH /api/students/:id — keeping same name on the same student should succeed (200)
const sameNamePatchReq = new Request('http://localhost/api/students/s1', {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
  body: JSON.stringify({ name: 'Alice Smith' }),
});
const sameNamePatchRes = await patchStudent({
  request: sameNamePatchReq,
  params: { id: 's1' },
  env: { DB: mockDb, JWT_SECRET: TEST_JWT_SECRET },
});
assert.equal(sameNamePatchRes.status, 200, 'Same name on same student should succeed with 200');

// 5. PATCH /api/students/:id — renaming to a unique name should succeed (200)
const validPatchReq = new Request('http://localhost/api/students/s1', {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
  body: JSON.stringify({ name: 'Alice Cooper' }),
});
const validPatchRes = await patchStudent({
  request: validPatchReq,
  params: { id: 's1' },
  env: { DB: mockDb, JWT_SECRET: TEST_JWT_SECRET },
});
assert.equal(validPatchRes.status, 200, 'Renaming to unique name should return 200');
const validPatchData = await validPatchRes.json();
assert.equal(validPatchData.data.student.name, 'Alice Cooper');

console.log('All student uniqueness and edit verification checks passed successfully!');

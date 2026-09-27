# Project: Venus CRM Fix Plan

## Architecture
- **Frontend Architecture**: React 18 + Vite 5 SPA + Tailwind CSS + TanStack Query v5 cache layer. Self-hosted `@fontsource/inter` (400, 500, 600, 700), axis-restricted Material Symbols Outlined font (`@24,400,0..1,0`).
- **Backend Architecture**: Cloudflare Pages Functions (`functions/`) ES modules running on Cloudflare Edge runtime using WebCrypto API. HMAC-SHA256 JWT auth with mandatory `context.env.JWT_SECRET`.
- **Database Architecture**: Cloudflare D1 (SQLite) binding via `context.env.DB`. 7 relational tables, 8 covering indexes, chunked batch operations (`CHUNK_SIZE = 50`).
- **Timezone Architecture**: Server and client synchronized to `Europe/Rome` timezone for deadline math and date strings.

```
┌────────────────────────────────────────────────────────────────────────┐
│               React 18 + Vite 5 + Tailwind CSS Frontend                │
│  - Self-Hosted @fontsource/inter (400, 500, 600, 700)                  │
│  - Axis-Restricted Material Symbols Outlined Font (@24,400,0..1,0)     │
│  - TanStack Query v5 Cache Layer (5-min staleTime on static endpoints) │
│  - Synchronized Europe/Rome Timezone Date Math                         │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP /api/* (Fetch Wrapper, no-store)
┌───────────────────────────────────▼────────────────────────────────────┐
│            Cloudflare Pages Functions (Edge ES Modules)                │
│  - WebCrypto PBKDF2 Password Hashing (Single 100k-iter path)           │
│  - HMAC-SHA256 JWT Authentication (Mandatory JWT_SECRET validation)    │
│  - Clean Modern Headers (Cache-Control: no-store; no Pragma/Expires)   │
│  - Deduplicated SQL Ordering & Status Enrichment                       │
│  - D1 Batch Chunking (CHUNK_SIZE = 50 limit protection)                │
│  - Dynamic Academic Year Resolution (${academic_year || year}-12-31)   │
│  - Self-Deletion Guard (userId === authUser.id -> 400 Bad Request)     │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ D1 Binding (context.env.DB)
┌───────────────────────────────────▼────────────────────────────────────┐
│                  Cloudflare D1 (Serverless SQLite)                     │
│  - 7 Normalized Relational Tables + 8 Covering Indexes                 │
│  - Atomic Batch Chunks (<= 50 SQL statements per transaction chunk)    │
└────────────────────────────────────────────────────────────────────────┘
```

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | F-01: D1 Schema & Indexes | 7 relational tables + 8 covering indexes in D1 | M1 | Survey |
| 2 | F-02: Bounded Batch Execution (BUG-7) | Chunked D1 execution (`CHUNK_SIZE = 50`) in `apply-template.js` and `students/index.js` | M1 | ORIGINAL_REQUEST §R4 |
| 3 | F-03: Single-Path PBKDF2 (R1/BUG-2) | Remove dual PBKDF2 compatibility path in `verifyPassword` | M1 | ORIGINAL_REQUEST §R1 |
| 4 | F-04: Strict JWT Secret (R1/SEC-1) | Remove `DEFAULT_JWT_SECRET`, throw on missing secret in `signJwt` and `getAuthUser` | M1 | ORIGINAL_REQUEST §R1 |
| 5 | F-05: Admin Self-Deletion Guard (BUG-9) | Return 400 if admin deletes self in `users/[id].js` | M1 | ORIGINAL_REQUEST §R4 |
| 6 | F-06: Dashboard SQL Sort Dedup (BUG-4) | Remove duplicate in-memory `rankStudents()` call in `dashboard.js` | M1 | ORIGINAL_REQUEST §R4 |
| 7 | F-07: Dynamic Fallback Year (BUG-6) | Replace hardcoded `'2026-12-31'` with dynamic academic year in `save-workflow.js` | M1 | ORIGINAL_REQUEST §R4 |
| 8 | F-08: Clean DB Headers (R5) | Remove `Pragma` and `Expires` from `buildHeaders()` in `db.js` | M1 | ORIGINAL_REQUEST §R5 |
| 9 | F-09: Remove Dead Tasks Alias (R5) | Remove redundant `tasks: stages` in `students/[id].js` | M1 | ORIGINAL_REQUEST §R5 |
| 10 | F-10: Self-Host Inter Font (R2/PERF-1) | Install `@fontsource/inter`, remove CDN lines in `index.html`, import in `src/main.jsx` | M2 | ORIGINAL_REQUEST §R2 |
| 11 | F-11: Restrict Material Symbols (R2) | Restrict font URL axes to `@24,400,0..1,0` in `index.html` | M2 | ORIGINAL_REQUEST §R2 |
| 12 | F-12: Clean Fetch Headers (R5) | Remove redundant `Cache-Control` and `Pragma` from `src/api.js` | M2 | ORIGINAL_REQUEST §R5 |
| 13 | F-13: Cache `/api/auth/me` (R3/PERF-2) | Move `/api/auth/me` to `useQuery` with 5m `staleTime` in `Layout.jsx` | M2 | ORIGINAL_REQUEST §R3 |
| 14 | F-14: Cache `/api/users` (R3/PERF-3) | Move `/api/users` to `useQuery` with 5m `staleTime` in `TaskList.jsx` (keep useEffect import) | M2 | ORIGINAL_REQUEST §R3 |
| 15 | F-15: Cache Timeline Queries (R3) | Move `/api/users` and `/api/templates` to `useQuery` in `StudentTimeline.jsx` | M2 | ORIGINAL_REQUEST §R3 |
| 16 | F-16: Rome Timezone Client (BUG-1) | Use `Intl.DateTimeFormat` with `Europe/Rome` in `StudentTimeline.jsx:today()` | M2 | ORIGINAL_REQUEST §R4 |
| 17 | F-17: Toggle Error Alert (BUG-5) | Alert user on toggle failure in `StudentTimeline.jsx` catch block | M2 | ORIGINAL_REQUEST §R4 |
| 18 | F-18: Test Suite Alignment | Align `test-*.js` files to pass test `JWT_SECRET` and assert modern headers | M3 | Survey & Acceptance Criteria |
| 19 | F-19: Build & Test Verification | Verify `npm run build` exits 0 and `npm test` exits 0 | M3 | Acceptance Criteria |
| 20 | F-20: Grep & File Diff Audit | Verify zero unapproved files and all grep assertions pass | M3 | Acceptance Criteria |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| 1 | Backend Security & Resilience | `functions/_shared/auth.js`, `functions/_shared/db.js`, `functions/api/dashboard.js`, `functions/api/students/[id].js`, `functions/api/students/index.js`, `functions/api/students/[id]/apply-template.js`, `functions/api/students/[id]/save-workflow.js`, `functions/api/users/[id].js` | none | DONE |
| 2 | Frontend Performance & UI Bugs | `package.json`, `index.html`, `src/main.jsx`, `src/api.js`, `src/components/Layout.jsx`, `src/pages/TaskList.jsx`, `src/pages/StudentTimeline.jsx` | M1 | DONE |
| 3 | Test Suite Alignment & Acceptance Gate | `test-cache-headers.js`, `test-student-uniqueness.js`, `test-instant-tasks.js`, `test-lock-unopened.js`, full acceptance criteria verification | M1, M2 | DONE |

## Interface Contracts
### `functions/_shared/auth.js` ↔ Route Handlers & Tests
- `signJwt(payload, secret)`: `secret` is required (type string, min length > 0). If falsy, throws `new Error('JWT_SECRET is required')`.
- `verifyJwt(token, secret)`: `secret` is required. If falsy, returns `null`.
- `getAuthUser(context)`: Reads `context.env?.JWT_SECRET`. If missing/falsy, throws `new Error('JWT_SECRET env var is required — set it in Cloudflare dashboard')`. Returns `{ ...payload, id: payload.sub }` or `null`.
- `verifyPassword(password, stored)`: Returns `Promise<boolean>`, single 100k iteration WebCrypto PBKDF2 check. No fallback.

### `functions/_shared/db.js` ↔ Frontend / Clients
- `buildHeaders(headers = {})`: Returns `Headers` with `Content-Type: application/json` and `Cache-Control: no-store, no-cache, must-revalidate`. Does NOT set `Pragma` or `Expires`.

### `src/api.js` ↔ Cloudflare Functions
- `request(method, path, body)`: Sends `cache: 'no-store'`, `credentials: 'include'`. Only sets `headers = { 'Content-Type': 'application/json' }` when `body !== undefined`. No manual `Cache-Control` or `Pragma` headers.

### `src/pages/TaskList.jsx` ↔ React
- Preserves `import { useState, useEffect } from 'react';`. Uses `useEffect` watching `users` array to initialize `selectedUser`.

## Code Layout
- `functions/_shared/`: Shared auth, database, and utility modules.
- `functions/api/`: Cloudflare Pages API endpoint handlers.
- `src/`: React 18 source code (components, pages, styles).
- `dist/`: Vite production bundle output.
- `test-*.js`: Node.js integration and unit test runners.

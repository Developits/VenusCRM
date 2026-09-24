# Project: Venus CRM Master Architecture & Specification

## Architecture
Venus CRM is a mobile-first study-abroad agency CRM built for Cloudflare Pages Functions + Cloudflare D1.

```
┌────────────────────────────────────────────────────────┐
│             React 18 + Vite + Tailwind CSS             │
│   (Desktop Top Nav / Mobile Bottom Bar - No Sidebar)   │
│   - Inter Typography Scale                             │
│   - Device Dark Mode (prefers-color-scheme: dark)      │
│   - Urgency Ranking & Deadline Status Badges           │
│   - Top-to-Bottom Historical Timeline Pipeline         │
│   - Multi-Column Workload Board with Pill Switcher     │
└──────────────────────────┬─────────────────────────────┘
                           │ HTTP /api/* (JSON & HttpOnly Cookie)
┌──────────────────────────▼─────────────────────────────┐
│          Cloudflare Pages Functions (Edge ES)          │
│   - WebCrypto PBKDF2 Password Hashing (100k iters)     │
│   - HMAC-SHA256 JWT in HttpOnly Strict Secure Cookies  │
│   - Dynamic In-Memory Ranking & Due Date Engine        │
│   - Atomic Template Propagation via D1 Batch API       │
└──────────────────────────┬─────────────────────────────┘
                           │ D1 Binding (DB)
┌──────────────────────────▼─────────────────────────────┐
│          Cloudflare D1 (Serverless Edge SQLite)        │
│   - 7 Relational Tables + 8 Performance Indexes        │
│   - 12-char Alphanumeric Nanoid Primary Keys           │
│   - Floating Point Position Zero-Renumbering Reorder   │
│   - Foreign Key Constraints & Cascades                 │
└────────────────────────────────────────────────────────┘
```

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | D1 Relational Schema | 7 SQLite tables (`users`, `templates`, `template_tasks`, `template_subtasks`, `students`, `student_tasks`, `student_subtasks`) with checks, foreign keys, and defaults | M1 | design.md §8 |
| 2 | Performance Indexes | 8 performance indexes covering email, position, foreign keys, deadline, and completion | M1 | design.md §8 |
| 3 | Seed Users | 2 Admin users (`admin@venus.com`, `sophia@venus.com`) and 2 Member users (`sarah@venus.com`, `alex@venus.com`) pre-hashed with WebCrypto PBKDF2 | M1 | ORIGINAL_REQUEST R1 |
| 4 | Seed Template | "Italy Master's Application" template with 4 stages and 10 subtasks with varying dependencies | M1 | ORIGINAL_REQUEST R1 |
| 5 | Seed Students | 4 students (Nahid with Italy template, Kamrul, Rahim, Jahid empty state) with realistic deadline spreads | M1 | ORIGINAL_REQUEST R1 |
| 6 | Wrangler D1 Binding | `wrangler.toml` configured with D1 binding `DB` for local simulation | M1 | ORIGINAL_REQUEST R1 |
| 7 | WebCrypto ID Generation | 12-character alphanumeric random ID generator via native WebCrypto (`crypto.getRandomValues`) | M1/M2 | design.md §8 |
| 8 | WebCrypto PBKDF2 Password Auth | Password hashing and verification using `crypto.subtle` PBKDF2-HMAC-SHA256 (100k iterations, 16-byte salt) | M2 | design.md §2, R2 |
| 9 | HMAC-SHA256 JWT Cookie Session | JWT generation and verification in `HttpOnly; SameSite=Strict; Secure; Max-Age=604800` cookies | M2 | design.md §2, R2 |
| 10 | Auth Endpoints | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | M2 | design.md §9 |
| 11 | Team Member Management | `GET /api/users`, `POST /api/users` (Admin only) | M2 | design.md §9 |
| 12 | Dynamic Dashboard Ranking API | `GET /api/dashboard` computing `is_open`, `due_days`, `approximate_days_remaining` and sorting per §6.3-6.4 | M2 | design.md §6, §9 |
| 13 | Student CRUD API | `POST /api/students` (Admin), `GET /api/students/:id`, `DELETE /api/students/:id` (Admin) | M2 | design.md §9 |
| 14 | Template Assignment API | `POST /api/students/:id/apply-template` copying template hierarchy into student tasks/subtasks | M2 | design.md §4, §9 |
| 15 | Custom Template Creation API | `POST /api/students/:id/create-custom-template` creating template and connecting student | M2 | design.md §4, §9 |
| 16 | Atomic Workflow Save API | `POST /api/students/:id/save-workflow` with `mode: 'implement'` (`db.batch` sync across all students) and `mode: 'fork'` | M2 | design.md §4, §9 |
| 17 | Standalone Subtasks API | `POST /api/students/:id/standalone-subtasks` adding ad-hoc subtasks to student | M2 | design.md §7.2, §9 |
| 18 | Subtask Toggle API | `PATCH /api/subtasks/:id/toggle` flipping completion, auto-completing parent task, cascading dependencies | M2 | design.md §6.1, §9 |
| 19 | Subtask Detail & Delete API | `PATCH /api/subtasks/:id`, `DELETE /api/subtasks/:id` | M2 | design.md §9 |
| 20 | Template Inspection API | `GET /api/templates`, `GET /api/templates/:id` | M2 | design.md §9 |
| 21 | Standard Response Envelope | `{ success: true, data: ... }` and `{ success: false, error: "..." }` with semantic HTTP codes | M2 | ORIGINAL_REQUEST R2 |
| 22 | React 18 + Vite + Tailwind Setup | Base frontend scaffolding configured with `npm run pages:dev` | M3 | ORIGINAL_REQUEST R3, R4 |
| 23 | Design System Tokens | Inter typography scale (6 levels), automatic dark mode via CSS variables with `darkMode: 'media'` | M3 | ORIGINAL_REQUEST Design System |
| 24 | Priority & Deadline Status Display | Priority pills (red/yellow/green) and deadline badges (pulsing red overdue, 1-5d red, 6-14d yellow, >14d muted, unopened italic, completed) | M3 | ORIGINAL_REQUEST Design System |
| 25 | App Navigation Shell | Top navbar on desktop, fixed bottom tab bar on mobile (4 tabs: Dashboard, Tasklist, Students, Templates), strictly no sidebar | M3 | ORIGINAL_REQUEST R3 |
| 26 | Universal SubtaskRow Component | Shared row component with checkbox, name, priority, assignee, deadline badge, and completion strikethrough sinking | M3 | ORIGINAL_REQUEST R3 |
| 27 | Login Page (`/login`) | Email/password login form, authentication state persistence, redirect to `/` | M3 | ORIGINAL_REQUEST R3 |
| 28 | Homepage Dashboard (`/`) | Urgency-ranked student list, 30s auto-sync polling with "synced X min ago" badge, instant toggle refresh | M3 | ORIGINAL_REQUEST R3, design.md §7.1 |
| 29 | Student Timeline Page (`/students/:id`) | Top-to-bottom pipeline (stage cards, vertical connectors, arrow icons), stage status colors, right-column standalone subtasks | M3 | ORIGINAL_REQUEST R3, design.md §7.2 |
| 30 | Edit Workflow Slide-In Panel | Slide-in panel for editing stages/subtasks, reordering, and Dual-Mode save ("Implement in this template" vs "Create a custom template") | M3 | ORIGINAL_REQUEST R3, design.md §7.2 |
| 31 | Add Standalone Task Modal/Sheet | Bottom sheet on mobile / slide-in panel on desktop for standalone task creation | M3 | ORIGINAL_REQUEST R3 |
| 32 | Empty State Workflow Picker | Centered card for student with no template showing template dropdown + "Apply Template" + "Create Custom Template" | M3 | ORIGINAL_REQUEST R3, design.md §7.2 |
| 33 | Tasklist Multi-Column Board (`/tasklist`) | Team member columns, mobile horizontal pill switcher, collapsible completed accordion | M3 | ORIGINAL_REQUEST R3, design.md §7.3 |
| 34 | Student Directory Page (`/students`) | Flat list of students, "+ New Student" admin modal/inline, navigation to student timeline | M3 | ORIGINAL_REQUEST R3 |
| 35 | Template Catalog Page (`/templates`) | Read-only view of all master templates and their stage/subtask hierarchy | M3 | ORIGINAL_REQUEST R3 |
| 36 | Mobile Responsiveness (375px) | Complete UI usability on 375px width (iPhone SE) with zero horizontal overflow | M3 | ORIGINAL_REQUEST Acceptance Criteria |
| 37 | Ponytail Senior Dev Compliance | Zero unnecessary dependencies, native HTML date inputs, plain JS integer date math, co-located components | M3 | ORIGINAL_REQUEST R4 |
| 38 | E2E Opaque-Box Test Suite | Comprehensive test suite covering Tiers 1-4 with test harness and `TEST_READY.md` | E2E Track | Project Pattern Dual Track |
| 39 | E2E Test Pass Verification | 100% pass of E2E test suite (Tiers 1-4) | M4 | Project Pattern Final Milestone |
| 40 | Adversarial Coverage Hardening | Tier 5 adversarial testing with Challengers to close coverage gaps | M4 | Project Pattern Final Milestone |
| 41 | Forensic Integrity Audit | Systematic integrity audit verifying genuine implementation and zero cheating | M4 | Project Pattern Final Milestone |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| E2E | E2E Testing Suite | Requirements-driven opaque-box test runner & Tiers 1-4 test suite (`TEST_INFRA.md`, `TEST_READY.md`) | none | DONE |
| M1 | Database, Schema, Seed & Config | `schema.sql`, `seed.sql`, `wrangler.toml`, `package.json` base, 12-char ID generator, local D1 validation | none | DONE |
| M2 | Backend API & WebCrypto Auth | `functions/_shared/`, `functions/api/`, all 18 routes, PBKDF2/JWT auth, D1 batching, ranking engine | M1 | IN_PROGRESS |
| M3 | React Frontend & Design System | Vite, React 18, Tailwind, Inter font, mobile-first shell, all 6 routes, timeline, boards, panels | M2 | PLANNED |
| M4 | E2E Test Pass & Hardening | Pass 100% E2E test suite (Tiers 1-4), Tier 5 adversarial testing, Forensic Integrity Audit | M3, E2E | PLANNED |

## Interface Contracts
### Client ↔ Cloudflare Pages Functions Backend
- Base URL: `/api/*`
- Auth: HttpOnly cookie named `auth_token` with JWT payload `{ sub, name, email, role, exp }`
- Response Envelope:
  ```json
  { "success": true, "data": { ... } }
  { "success": false, "error": "Descriptive message" }
  ```
- Standard Status Codes: `200 OK`, `201 Created`, `400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `500 Internal Server Error`.

### Backend ↔ Cloudflare D1 SQLite Database
- Binding: `context.env.DB`
- Primary Keys: 12-char alphanumeric string `[0-9A-Za-z]`
- Timestamps: ISO-8601 strings or SQLite `datetime('now')`
- Booleans: `INTEGER` (`0` or `1`)
- Positions: `REAL` for zero-renumbering midpoint ordering `(prev + next) / 2`
- Atomic multi-statement writes: `await db.batch([stmt1, stmt2, ...])`

## Code Layout
```
venus/
├── .agents/                    # Agent metadata (plans, progress, handoffs)
├── functions/                  # Cloudflare Pages Functions (Edge API)
│   ├── _shared/
│   │   ├── auth.js             # WebCrypto PBKDF2, JWT sign/verify, cookies
│   │   ├── id.js               # 12-char alphanumeric ID generator
│   │   └── db.js               # Ranking engine, date arithmetic, response helpers
│   └── api/
│       ├── auth/               # login.js, logout.js, me.js
│       ├── users/              # index.js
│       ├── dashboard.js        # GET /api/dashboard (urgency ranked)
│       ├── students/           # index.js, [id].js, apply-template.js, etc.
│       ├── templates/          # index.js, [id].js
│       └── subtasks/           # [id].js, toggle.js
├── src/                        # React 18 Frontend
│   ├── components/             # Universally shared components (SubtaskRow, Layout Shell)
│   ├── pages/                  # Login, Dashboard, StudentTimeline, Tasklist, Students, Templates
│   ├── App.jsx                 # Routes & Navigation Shell
│   ├── main.jsx                # React root mount
│   └── index.css               # Inter font import, Tailwind directives, CSS variables for dark mode
├── tests/                      # E2E test suite (Tiers 1-4)
│   ├── harness/                # Test runner and assertions
│   ├── tier1_features/
│   ├── tier2_boundaries/
│   ├── tier3_pairwise/
│   └── tier4_workloads/
├── schema.sql                  # D1 SQLite schema (7 tables, 8 indexes)
├── seed.sql                    # Initial seed data (4 users, 1 template, 4 students)
├── wrangler.toml               # Wrangler Cloudflare Pages & D1 binding configuration
├── tailwind.config.js          # Tailwind tokens (darkMode: 'media', custom colors, Inter)
├── vite.config.js              # Vite configuration
└── package.json                # Zero bloat dependencies & scripts
```

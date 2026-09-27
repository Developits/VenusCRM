-- ============================================================================
-- Venus CRM - SQLite DDL Schema for Cloudflare D1
-- Single Source of Truth: design.md Section 8 & ORIGINAL_REQUEST.md R1
-- ============================================================================

PRAGMA foreign_keys = ON;

-- ============================================================================
-- 1. USERS
-- Agency staff accounts (Admins and Processing Officers / Counselors)
-- ============================================================================
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'member')) DEFAULT 'member',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- ============================================================================
-- 2. TEMPLATES
-- Reusable application lifecycle definitions
-- R3: archived_at column for soft-delete
-- ============================================================================
CREATE TABLE IF NOT EXISTS templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    version INTEGER NOT NULL DEFAULT 1,
    archived_at TEXT DEFAULT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_templates_name ON templates(name);
CREATE INDEX IF NOT EXISTS idx_templates_archived ON templates(archived_at);

-- ============================================================================
-- 3. TEMPLATE TASKS (Milestones / Stages)
-- Pipeline milestone categories within a template
-- ============================================================================
CREATE TABLE IF NOT EXISTS template_tasks (
    id TEXT PRIMARY KEY,
    template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    position REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_template_tasks_template_pos ON template_tasks(template_id, position);

-- ============================================================================
-- 4. TEMPLATE SUBTASKS
-- Template actionable items with rules, duration, and dependencies
-- R1: opening_date and deadline_date store MM-DD text (intake year from student)
-- R4: duration_days >= 1 CHECK constraint
-- ============================================================================
CREATE TABLE IF NOT EXISTS template_subtasks (
    id TEXT PRIMARY KEY,
    template_task_id TEXT NOT NULL REFERENCES template_tasks(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    priority TEXT NOT NULL CHECK(priority IN ('red', 'yellow', 'green')) DEFAULT 'green',
    assigned_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    duration_days INTEGER NOT NULL DEFAULT 1 CHECK(duration_days >= 1),
    dependency_type TEXT NOT NULL CHECK(dependency_type IN ('none', 'date', 'task', 'subtask')) DEFAULT 'none',
    dependency_task_id TEXT REFERENCES template_tasks(id) ON DELETE SET NULL,
    dependency_subtask_id TEXT REFERENCES template_subtasks(id) ON DELETE SET NULL,
    -- ponytail: TEXT stores MM-DD format; application layer validates format in Phase 2
    opening_date TEXT, -- MM-DD text format (day-month without year)
    deadline_date TEXT, -- MM-DD text format (day-month without year)
    position REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_template_subtasks_task_pos ON template_subtasks(template_task_id, position);

-- ============================================================================
-- 5. STUDENTS
-- Applicant profiles
-- R1: academic_year INTEGER column
-- ============================================================================
CREATE TABLE IF NOT EXISTS students (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    template_id TEXT REFERENCES templates(id) ON DELETE SET NULL,
    academic_year INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_students_name_unique ON students(name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_students_template ON students(template_id);
CREATE INDEX IF NOT EXISTS idx_students_academic_year ON students(academic_year);

-- ============================================================================
-- 6. STUDENT TASKS
-- Live stage instances instantiated for an applicant
-- ============================================================================
CREATE TABLE IF NOT EXISTS student_tasks (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    template_task_id TEXT REFERENCES template_tasks(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    description TEXT,
    position REAL NOT NULL DEFAULT 0,
    is_completed INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_student_tasks_student_pos ON student_tasks(student_id, position);

-- ============================================================================
-- 7. STUDENT SUBTASKS
-- Live actionable subtask items (both stage subtasks and standalone subtasks)
-- R2: CHECK (is_standalone = 1 OR student_task_id IS NOT NULL)
-- R4: duration_days >= 1 CHECK constraint
-- R5: computed_is_open and computed_due_days stored computed columns
-- ============================================================================
CREATE TABLE IF NOT EXISTS student_subtasks (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    student_task_id TEXT REFERENCES student_tasks(id) ON DELETE CASCADE,
    template_subtask_id TEXT REFERENCES template_subtasks(id) ON DELETE SET NULL,
    is_standalone INTEGER NOT NULL DEFAULT 0,
    name TEXT NOT NULL,
    description TEXT,
    priority TEXT NOT NULL CHECK(priority IN ('red', 'yellow', 'green')) DEFAULT 'green',
    assigned_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    duration_days INTEGER NOT NULL DEFAULT 1 CHECK(duration_days >= 1),
    dependency_type TEXT NOT NULL CHECK(dependency_type IN ('none', 'date', 'task', 'subtask')) DEFAULT 'none',
    dependency_task_id TEXT REFERENCES student_tasks(id) ON DELETE SET NULL,
    dependency_subtask_id TEXT REFERENCES student_subtasks(id) ON DELETE SET NULL,
    opening_date TEXT,
    deadline_date TEXT NOT NULL,
    position REAL NOT NULL DEFAULT 0,
    is_completed INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    computed_is_open INTEGER NOT NULL DEFAULT 0,
    computed_due_days INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK (is_standalone = 1 OR student_task_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_student_subtasks_student_comp ON student_subtasks(student_id, is_completed);
CREATE INDEX IF NOT EXISTS idx_student_subtasks_deadline ON student_subtasks(deadline_date);
CREATE INDEX IF NOT EXISTS idx_student_subtasks_assigned ON student_subtasks(assigned_user_id);
-- ponytail: compound index enables direct SQL scan for computed ranking and pagination
CREATE INDEX IF NOT EXISTS idx_student_subtasks_computed ON student_subtasks(computed_is_open, computed_due_days);

-- ============================================================================
-- 8. INSTANT TASKS
-- Team-member-specific quick tasks not linked to any student.
-- Always open (no dependency columns). start_date = creation date (YYYY-MM-DD).
-- deadline_date = start_date + duration_days (computed at INSERT time).
-- ============================================================================
CREATE TABLE IF NOT EXISTS instant_tasks (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    priority TEXT NOT NULL CHECK(priority IN ('red', 'yellow', 'green')) DEFAULT 'red',
    assigned_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    duration_days INTEGER NOT NULL DEFAULT 1 CHECK(duration_days >= 1),
    start_date TEXT NOT NULL,       -- YYYY-MM-DD, set to creation date
    deadline_date TEXT NOT NULL,    -- YYYY-MM-DD, = start_date + duration_days
    is_completed INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_instant_tasks_assignee ON instant_tasks(assigned_user_id, is_completed);
CREATE INDEX IF NOT EXISTS idx_instant_tasks_deadline ON instant_tasks(deadline_date);

-- ============================================================================
-- Venus CRM - SQLite Seed Data for Cloudflare D1
-- Team: Musfiq (admin), Tonmoy (admin), Nahid (member), Tanver (member)
-- Password for all accounts: 'Password123!'
-- Hashed via WebCrypto PBKDF2-HMAC-SHA256 (100,000 iterations, 16-byte random salt)
-- ============================================================================

PRAGMA foreign_keys = ON;

-- ============================================================================
-- 1. USERS (4 Users: 2 Admins/Managers, 2 Members)
-- ============================================================================
INSERT OR REPLACE INTO users (id, name, email, password_hash, role) VALUES
('usrMusfiq001', 'Musfiq', 'musfiq@hermeshousing.com', 'c891e65b8ad9ea513c9f8b74809d471f:b260cd31a339c0d563b3e0fff67ef132e5c6be8f256255ab37113b411474b029', 'admin'),
('usrTonmoy001', 'Tonmoy', 'tonmoy@hermeshousing.com', 'e081a24bc1d21e35545970fb9d59b15b:a0b0d78a11276bd1362c4680ef63db6e3a19ad221cc86c76ec6f4681f0eabf20', 'admin'),
('usrNahid0001', 'Nahid', 'nahid@hermeshousing.com', '26bd335f1cb1965f951ba237178838ed:de9302595f1efd60fbef68925fbf153eabbd0ffa1ff9f7ff94e451dd23375a48', 'member'),
('usrTanver001', 'Tanver', 'tanver@hermeshousing.com', 'b146c417e144a068aba22b0cd5822af6:3b6ff381b221a07cad7532a06ea53d4246edb621bad7455e97cda5836e12e3b4', 'member');

-- ============================================================================
-- 2. TEMPLATES (1 Premade Master Template: "Italy Master's Application")
-- ============================================================================
INSERT OR REPLACE INTO templates (id, name, description, created_by, version) VALUES
('tplItaly0001', 'Italy Master''s Application', 'Standard admissions and visa workflow for public universities in Italy, including pre-enrollment and CIMEA verification.', 'usrMusfiq001', 1);

-- ============================================================================
-- 3. TEMPLATE TASKS (4 Stages)
-- ============================================================================
INSERT OR REPLACE INTO template_tasks (id, template_id, name, description, position) VALUES
('tskStage0001', 'tplItaly0001', 'Research & University Selection', 'Identify target universities, verify degree eligibility, and check minimum entry qualifications.', 100.0),
('tskStage0002', 'tplItaly0001', 'Application Submission', 'Prepare motivation statement, gather academic dossier, and submit university portal applications.', 200.0),
('tskStage0003', 'tplItaly0001', 'Universitaly Pre-Enrollment & CIMEA', 'Obtain comparability certificate from CIMEA and complete Universitaly ministerial registration.', 300.0),
('tskStage0004', 'tplItaly0001', 'Visa Application & Embassy Appointment', 'Secure embassy visa interview date, assemble financial documentation, and obtain entry visa.', 400.0);

-- ============================================================================
-- 4. TEMPLATE SUBTASKS (10 Subtasks across 4 Stages)
-- assigned_user_id: Nahid and Tanver as processing officers
-- ============================================================================
-- Stage 1 Subtasks
INSERT OR REPLACE INTO template_subtasks (id, template_task_id, name, description, priority, assigned_user_id, duration_days, dependency_type, dependency_task_id, dependency_subtask_id, opening_date, deadline_date, position) VALUES
('subItaly0001', 'tskStage0001', 'Shortlist 3 Target Italian Universities', 'Select 3 degree programs that match applicant profile and GPA.', 'yellow', 'usrNahid0001', 5, 'none', NULL, NULL, NULL, '09-15', 10.0),
('subItaly0002', 'tskStage0001', 'Review Degree Eligibility & Min GPA (CIMEA rules)', 'Check specific curriculum requirements and minimum ECTS equivalents.', 'green', 'usrNahid0001', 3, 'subtask', NULL, 'subItaly0001', NULL, '09-20', 20.0),
('subItaly0003', 'tskStage0001', 'Verify English Language Proficiency (IELTS 6.5)', 'Validate language proficiency test report or arrange test date.', 'red', 'usrTanver001', 7, 'none', NULL, NULL, NULL, '09-30', 30.0);

-- Stage 2 Subtasks
INSERT OR REPLACE INTO template_subtasks (id, template_task_id, name, description, priority, assigned_user_id, duration_days, dependency_type, dependency_task_id, dependency_subtask_id, opening_date, deadline_date, position) VALUES
('subItaly0004', 'tskStage0002', 'Draft Statement of Purpose (SOP) & Academic CV', 'Compose tailored statement of purpose and formatted Europass CV.', 'red', 'usrNahid0001', 10, 'task', 'tskStage0001', NULL, NULL, '10-15', 10.0),
('subItaly0005', 'tskStage0002', 'Collect Notarized Transcripts & 2 Recommendation Letters', 'Gather attested academic transcripts and faculty reference letters.', 'yellow', 'usrTanver001', 7, 'subtask', NULL, 'subItaly0004', NULL, '10-31', 20.0),
('subItaly0006', 'tskStage0002', 'Submit Online University Application Portals & Pay Fees', 'Finalize portal submissions and verify application payment receipts.', 'red', 'usrNahid0001', 2, 'subtask', NULL, 'subItaly0005', NULL, '11-15', 30.0);

-- Stage 3 Subtasks
INSERT OR REPLACE INTO template_subtasks (id, template_task_id, name, description, priority, assigned_user_id, duration_days, dependency_type, dependency_task_id, dependency_subtask_id, opening_date, deadline_date, position) VALUES
('subItaly0007', 'tskStage0003', 'Apply for CIMEA Statement of Comparability / Verification', 'Order official qualification verification certificates via CIMEA DiploMe platform.', 'yellow', 'usrTanver001', 15, 'task', 'tskStage0002', NULL, NULL, '12-01', 10.0),
('subItaly0008', 'tskStage0003', 'Submit Universitaly Pre-Enrollment Application', 'Upload admission letter and pre-enroll on the official Italian government portal.', 'red', 'usrNahid0001', 4, 'subtask', NULL, 'subItaly0007', NULL, '12-15', 20.0);

-- Stage 4 Subtasks
INSERT OR REPLACE INTO template_subtasks (id, template_task_id, name, description, priority, assigned_user_id, duration_days, dependency_type, dependency_task_id, dependency_subtask_id, opening_date, deadline_date, position) VALUES
('subItaly0009', 'tskStage0004', 'Book VFS / Italian Embassy Visa Appointment', 'Secure visa interview slot at the responsible diplomatic mission or VFS centre.', 'red', 'usrTanver001', 14, 'task', 'tskStage0003', NULL, NULL, '12-30', 10.0),
('subItaly0010', 'tskStage0004', 'Prepare Financial Dossier, Bank Solvency & Health Insurance', 'Assemble 6-month bank statement, sponsor affidavits, and international medical cover.', 'yellow', 'usrNahid0001', 7, 'subtask', NULL, 'subItaly0009', NULL, '01-15', 20.0);

-- ============================================================================
-- 5. STUDENTS (4 Students: Nahid, Kamrul, Rahim, Jahid)
-- Nahid has template assigned and academic_year = 2026; others have no template
-- ============================================================================
INSERT OR REPLACE INTO students (id, name, template_id, academic_year) VALUES
('stuNahid0001', 'Nahid', 'tplItaly0001', 2026),
('stuKamrul001', 'Kamrul', NULL, NULL),
('stuRahim0001', 'Rahim', NULL, NULL),
('stuJahid0001', 'Jahid', NULL, NULL);

-- ============================================================================
-- 6. STUDENT TASKS (4 Instantiated Stages for Nahid)
-- Stage 1 is Completed; Stage 2 is Active; Stages 3 & 4 are Pending
-- ============================================================================
INSERT OR REPLACE INTO student_tasks (id, student_id, template_task_id, name, description, position, is_completed, completed_at) VALUES
('stkNahid0001', 'stuNahid0001', 'tskStage0001', 'Research & University Selection', 'Identify target universities, verify degree eligibility, and check minimum entry qualifications.', 100.0, 1, datetime('now', '-5 days')),
('stkNahid0002', 'stuNahid0001', 'tskStage0002', 'Application Submission', 'Prepare motivation statement, gather academic dossier, and submit university portal applications.', 200.0, 0, NULL),
('stkNahid0003', 'stuNahid0001', 'tskStage0003', 'Universitaly Pre-Enrollment & CIMEA', 'Obtain comparability certificate from CIMEA and complete Universitaly ministerial registration.', 300.0, 0, NULL),
('stkNahid0004', 'stuNahid0001', 'tskStage0004', 'Visa Application & Embassy Appointment', 'Secure embassy visa interview date, assemble financial documentation, and obtain entry visa.', 400.0, 0, NULL);

-- ============================================================================
-- 7. STUDENT SUBTASKS (Instantiated Workflow for Nahid + Standalone Subtask)
-- ============================================================================
-- Stage 1 Subtasks (All Completed)
INSERT OR REPLACE INTO student_subtasks (id, student_id, student_task_id, template_subtask_id, is_standalone, name, description, priority, assigned_user_id, duration_days, dependency_type, dependency_task_id, dependency_subtask_id, opening_date, deadline_date, position, is_completed, completed_at, computed_is_open, computed_due_days) VALUES
('ssbNahid0001', 'stuNahid0001', 'stkNahid0001', 'subItaly0001', 0, 'Shortlist 3 Target Italian Universities', 'Select 3 degree programs that match applicant profile and GPA.', 'yellow', 'usrNahid0001', 5, 'none', NULL, NULL, NULL, date('now', '-10 days'), 10.0, 1, datetime('now', '-6 days'), 1, -10),
('ssbNahid0002', 'stuNahid0001', 'stkNahid0001', 'subItaly0002', 0, 'Review Degree Eligibility & Min GPA (CIMEA rules)', 'Check specific curriculum requirements and minimum ECTS equivalents.', 'green', 'usrNahid0001', 3, 'subtask', NULL, 'ssbNahid0001', NULL, date('now', '-7 days'), 20.0, 1, datetime('now', '-5 days'), 1, -7),
('ssbNahid0003', 'stuNahid0001', 'stkNahid0001', 'subItaly0003', 0, 'Verify English Language Proficiency (IELTS 6.5)', 'Validate language proficiency test report or arrange test date.', 'red', 'usrTanver001', 7, 'none', NULL, NULL, NULL, date('now', '-6 days'), 30.0, 1, datetime('now', '-5 days'), 1, -6);

-- Stage 2 Subtasks (Active Stage: 1 Overdue, 1 Due Soon, 1 In Progress)
INSERT OR REPLACE INTO student_subtasks (id, student_id, student_task_id, template_subtask_id, is_standalone, name, description, priority, assigned_user_id, duration_days, dependency_type, dependency_task_id, dependency_subtask_id, opening_date, deadline_date, position, is_completed, completed_at, computed_is_open, computed_due_days) VALUES
('ssbNahid0004', 'stuNahid0001', 'stkNahid0002', 'subItaly0004', 0, 'Draft Statement of Purpose (SOP) & Academic CV', 'Compose tailored statement of purpose and formatted Europass CV.', 'red', 'usrNahid0001', 10, 'task', 'stkNahid0001', NULL, NULL, date('now', '-2 days'), 10.0, 0, NULL, 1, -2),
('ssbNahid0005', 'stuNahid0001', 'stkNahid0002', 'subItaly0005', 0, 'Collect Notarized Transcripts & 2 Recommendation Letters', 'Gather attested academic transcripts and faculty reference letters.', 'yellow', 'usrTanver001', 7, 'subtask', NULL, 'ssbNahid0004', NULL, date('now', '+3 days'), 20.0, 0, NULL, 0, 3),
('ssbNahid0006', 'stuNahid0001', 'stkNahid0002', 'subItaly0006', 0, 'Submit Online University Application Portals & Pay Fees', 'Finalize portal submissions and verify application payment receipts.', 'red', 'usrNahid0001', 2, 'subtask', NULL, 'ssbNahid0005', NULL, date('now', '+8 days'), 30.0, 0, NULL, 0, 8);

-- Stage 3 Subtasks (Pending Stage)
INSERT OR REPLACE INTO student_subtasks (id, student_id, student_task_id, template_subtask_id, is_standalone, name, description, priority, assigned_user_id, duration_days, dependency_type, dependency_task_id, dependency_subtask_id, opening_date, deadline_date, position, is_completed, completed_at, computed_is_open, computed_due_days) VALUES
('ssbNahid0007', 'stuNahid0001', 'stkNahid0003', 'subItaly0007', 0, 'Apply for CIMEA Statement of Comparability / Verification', 'Order official qualification verification certificates via CIMEA DiploMe platform.', 'yellow', 'usrTanver001', 15, 'task', 'stkNahid0002', NULL, NULL, date('now', '+30 days'), 10.0, 0, NULL, 0, 30),
('ssbNahid0008', 'stuNahid0001', 'stkNahid0003', 'subItaly0008', 0, 'Submit Universitaly Pre-Enrollment Application', 'Upload admission letter and pre-enroll on the official Italian government portal.', 'red', 'usrNahid0001', 4, 'subtask', NULL, 'ssbNahid0007', NULL, date('now', '+35 days'), 20.0, 0, NULL, 0, 35);

-- Stage 4 Subtasks (Pending Stage)
INSERT OR REPLACE INTO student_subtasks (id, student_id, student_task_id, template_subtask_id, is_standalone, name, description, priority, assigned_user_id, duration_days, dependency_type, dependency_task_id, dependency_subtask_id, opening_date, deadline_date, position, is_completed, completed_at, computed_is_open, computed_due_days) VALUES
('ssbNahid0009', 'stuNahid0001', 'stkNahid0004', 'subItaly0009', 0, 'Book VFS / Italian Embassy Visa Appointment', 'Secure visa interview slot at the responsible diplomatic mission or VFS centre.', 'red', 'usrTanver001', 14, 'task', 'stkNahid0003', NULL, NULL, date('now', '+50 days'), 10.0, 0, NULL, 0, 50),
('ssbNahid0010', 'stuNahid0001', 'stkNahid0004', 'subItaly0010', 0, 'Prepare Financial Dossier, Bank Solvency & Health Insurance', 'Assemble 6-month bank statement, sponsor affidavits, and international medical cover.', 'yellow', 'usrNahid0001', 7, 'subtask', NULL, 'ssbNahid0009', NULL, date('now', '+60 days'), 20.0, 0, NULL, 0, 60);

-- Standalone Subtask (Belongs to Nahid, no stage)
INSERT OR REPLACE INTO student_subtasks (id, student_id, student_task_id, template_subtask_id, is_standalone, name, description, priority, assigned_user_id, duration_days, dependency_type, dependency_task_id, dependency_subtask_id, opening_date, deadline_date, position, is_completed, completed_at, computed_is_open, computed_due_days) VALUES
('ssbNahid0011', 'stuNahid0001', NULL, NULL, 1, 'Order Apostille for High School Certificate', 'Submit original high school certificates to Education Board and Ministry of Foreign Affairs for apostille stamp.', 'yellow', 'usrNahid0001', 5, 'none', NULL, NULL, NULL, date('now', '+12 days'), 500.0, 0, NULL, 1, 12);

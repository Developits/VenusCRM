/**
 * functions/api/students/index.js
 *
 * GET /api/students — List students
 * POST /api/students — Create student (Admin only, optional template instantiation)
 */

import { getAuthUser } from '../../_shared/auth.js';
import { jsonSuccess, jsonError, parseJson, updateComputedColumns, getTodayInTimezone } from '../../_shared/db.js';
import { generateId } from '../../_shared/id.js';

/**
 * GET /api/students
 * Lists all active students ordered alphabetically by name.
 */
export async function onRequestGet(context) {
  try {
    const user = await getAuthUser(context);
    if (!user) {
      return jsonError('Authentication required', 401);
    }

    const { results } = await context.env.DB.prepare(
      'SELECT id, name, template_id, academic_year, created_at, updated_at FROM students ORDER BY name ASC'
    ).all();

    return jsonSuccess({ students: results || [] }, 200);
  } catch (err) {
    return jsonError(err.message || 'Internal server error', 500);
  }
}

/**
 * POST /api/students
 * Creates a new student profile (Admin only). Optionally applies a template.
 */
export async function onRequestPost(context) {
  try {
    const user = await getAuthUser(context);
    if (!user) {
      return jsonError('Authentication required', 401);
    }
    if (user.role !== 'admin') {
      return jsonError('Admin access required', 403);
    }

    const body = await parseJson(context.request);
    if (!body || typeof body.name !== 'string' || !body.name.trim()) {
      return jsonError('Student name is required', 400);
    }

    const name = body.name.trim();

    // Check duplicate student name (case-insensitive)
    const existing = await context.env.DB.prepare(
      'SELECT id FROM students WHERE name = ? COLLATE NOCASE'
    ).bind(name).first();
    if (existing) {
      return jsonError('A student with this name already exists', 409);
    }

    const templateId = body.template_id || null;
    const academicYear = body?.academic_year !== undefined && body?.academic_year !== null && !isNaN(Number(body.academic_year))
      ? parseInt(body.academic_year, 10)
      : null;
    const studentId = generateId();

    if (templateId) {
      // Verify template exists
      const tmpl = await context.env.DB.prepare('SELECT id FROM templates WHERE id = ?')
        .bind(templateId)
        .first();
      if (!tmpl) {
        return jsonError('Template not found', 404);
      }

      // Fetch template hierarchy
      const tmplTasksRes = await context.env.DB.prepare(
        'SELECT * FROM template_tasks WHERE template_id = ? ORDER BY position ASC'
      ).bind(templateId).all();

      const tmplSubtasksRes = await context.env.DB.prepare(
        'SELECT * FROM template_subtasks WHERE template_task_id IN (SELECT id FROM template_tasks WHERE template_id = ?) ORDER BY position ASC'
      ).bind(templateId).all();

      const taskMap = new Map();
      const subtaskMap = new Map();

      for (const tt of tmplTasksRes.results || []) {
        taskMap.set(tt.id, generateId());
      }
      for (const ts of tmplSubtasksRes.results || []) {
        subtaskMap.set(ts.id, generateId());
      }

      const statements = [];
      // 1. Insert student
      statements.push(
        context.env.DB.prepare('INSERT INTO students (id, name, template_id, academic_year) VALUES (?, ?, ?, ?)')
          .bind(studentId, name, templateId, academicYear)
      );

      // 2. Insert student tasks
      for (const tt of tmplTasksRes.results || []) {
        const stId = taskMap.get(tt.id);
        statements.push(
          context.env.DB.prepare(`
            INSERT INTO student_tasks (id, student_id, template_task_id, name, description, position, is_completed)
            VALUES (?, ?, ?, ?, ?, ?, 0)
          `).bind(stId, studentId, tt.id, tt.name, tt.description || '', tt.position || 0)
        );
      }

      // 3. Insert student subtasks
      const effectiveYear = academicYear || 2026;
      for (const ts of tmplSubtasksRes.results || []) {
        const ssId = subtaskMap.get(ts.id);
        const studentTaskId = taskMap.get(ts.template_task_id);
        const depTaskId = ts.dependency_task_id ? (taskMap.get(ts.dependency_task_id) || null) : null;
        const depSubtaskId = ts.dependency_subtask_id ? (subtaskMap.get(ts.dependency_subtask_id) || null) : null;

        let deadlineDate = `${effectiveYear}-12-31`;
        if (ts.deadline_date) {
          deadlineDate = ts.deadline_date.length === 5 ? `${effectiveYear}-${ts.deadline_date}` : ts.deadline_date;
        }
        let openingDate = null;
        if (ts.opening_date) {
          openingDate = ts.opening_date.length === 5 ? `${effectiveYear}-${ts.opening_date}` : ts.opening_date;
        }

        statements.push(
          context.env.DB.prepare(`
            INSERT INTO student_subtasks
            (id, student_id, student_task_id, template_subtask_id, is_standalone, name, description, priority, assigned_user_id, duration_days, dependency_type, dependency_task_id, dependency_subtask_id, opening_date, deadline_date, position, is_completed)
            VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
          `).bind(
            ssId, studentId, studentTaskId, ts.id, ts.name, ts.description || '',
            ts.priority || 'green', ts.assigned_user_id || null, ts.duration_days || 1,
            ts.dependency_type || 'none', depTaskId, depSubtaskId,
            openingDate, deadlineDate, ts.position || 0
          )
        );
      }

      const CHUNK_SIZE = 50;
      for (let i = 0; i < statements.length; i += CHUNK_SIZE) {
        await context.env.DB.batch(statements.slice(i, i + CHUNK_SIZE));
      }

      const todayStr = getTodayInTimezone(context.env?.AGENCY_TIMEZONE || 'Europe/Rome');
      await updateComputedColumns(context.env.DB, studentId, todayStr);
    } else {
      await context.env.DB.prepare('INSERT INTO students (id, name, template_id, academic_year) VALUES (?, ?, NULL, ?)')
        .bind(studentId, name, academicYear)
        .run();
    }

    const created = await context.env.DB.prepare('SELECT * FROM students WHERE id = ?')
      .bind(studentId)
      .first();

    return jsonSuccess({ student: created }, 201);
  } catch (err) {
    return jsonError(err.message || 'Internal server error', 500);
  }
}

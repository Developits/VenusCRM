/**
 * functions/api/students/[id]/apply-template.js
 * POST /api/students/:id/apply-template
 *
 * Connects an existing master template to an unconfigured student profile.
 * Enforces the Template Locking Rule: once a template is assigned, swapping is locked.
 */

import { getAuthUser } from '../../../_shared/auth.js';
import { jsonSuccess, jsonError, parseJson, updateComputedColumns, getTodayInTimezone } from '../../../_shared/db.js';
import { generateId } from '../../../_shared/id.js';

export async function onRequestPost(context) {
  try {
    const user = await getAuthUser(context);
    if (!user) {
      return jsonError('Authentication required', 401);
    }

    const studentId = context.params.id;
    const student = await context.env.DB.prepare('SELECT * FROM students WHERE id = ?')
      .bind(studentId)
      .first();

    if (!student) {
      return jsonError('Student not found', 404);
    }

    // Template Locking Rule per design.md §4
    if (student.template_id) {
      return jsonError(
        'Template already assigned to student. Swapping is locked; use edit workflow (Implement or Fork).',
        400
      );
    }

    const body = await parseJson(context.request);
    const templateId = body?.template_id;
    if (!templateId) {
      return jsonError('template_id is required', 400);
    }

    const academicYear = (body?.academic_year !== undefined && body?.academic_year !== null)
      ? body.academic_year
      : student.academic_year;

    if (academicYear === undefined || academicYear === null || !Number.isInteger(Number(academicYear))) {
      return jsonError('academic_year is required (integer)', 400);
    }
    const yearInt = parseInt(academicYear, 10);

    // Verify template exists
    const tmpl = await context.env.DB.prepare('SELECT id FROM templates WHERE id = ?')
      .bind(templateId)
      .first();

    if (!tmpl) {
      return jsonError('Template not found', 404);
    }

    // Fetch master template tasks & subtasks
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

    // 1. Update student template_id and academic_year
    statements.push(
      context.env.DB.prepare("UPDATE students SET template_id = ?, academic_year = ?, updated_at = datetime('now') WHERE id = ?")
        .bind(templateId, yearInt, studentId)
    );

    // 2. Instantiate student_tasks
    for (const tt of tmplTasksRes.results || []) {
      const stId = taskMap.get(tt.id);
      statements.push(
        context.env.DB.prepare(`
          INSERT INTO student_tasks (id, student_id, template_task_id, name, description, position, is_completed)
          VALUES (?, ?, ?, ?, ?, ?, 0)
        `).bind(stId, studentId, tt.id, tt.name, tt.description || '', tt.position || 0)
      );
    }

    // 3. Instantiate student_subtasks (preserving dependency links via ID maps)
    for (const ts of tmplSubtasksRes.results || []) {
      const ssId = subtaskMap.get(ts.id);
      const studentTaskId = taskMap.get(ts.template_task_id);
      const depTaskId = ts.dependency_task_id ? (taskMap.get(ts.dependency_task_id) || null) : null;
      const depSubtaskId = ts.dependency_subtask_id ? (subtaskMap.get(ts.dependency_subtask_id) || null) : null;

      // Synthesize YYYY-MM-DD dates from template MM-DD
      let deadlineDate = `${yearInt}-12-31`;
      if (ts.deadline_date) {
        deadlineDate = ts.deadline_date.length === 5 ? `${yearInt}-${ts.deadline_date}` : ts.deadline_date;
      }

      let openingDate = null;
      if (ts.opening_date) {
        openingDate = ts.opening_date.length === 5 ? `${yearInt}-${ts.opening_date}` : ts.opening_date;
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

    const todayStr = getTodayInTimezone(context.env.AGENCY_TIMEZONE || 'Europe/Rome');
    await updateComputedColumns(context.env.DB, studentId, todayStr);

    return jsonSuccess({
      student_id: studentId,
      template_id: templateId,
      academic_year: yearInt,
      message: 'Template applied successfully',
    }, 200);
  } catch (err) {
    return jsonError(err.message || 'Internal server error', 500);
  }
}

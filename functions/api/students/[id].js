/**
 * functions/api/students/[id].js
 *
 * GET /api/students/:id — View student details, stages, and standalone tasks
 * PATCH /api/students/:id — Update student name with uniqueness check (Admin only)
 * DELETE /api/students/:id — Delete student with cascade (Admin only)
 */

import { getAuthUser } from '../../_shared/auth.js';
import {
  jsonSuccess,
  jsonError,
  parseJson,
  evaluateIsOpen,
  calculateDueMath,
  formatDeadlineStatus,
  getTodayInTimezone,
} from '../../_shared/db.js';

/**
 * GET /api/students/:id
 * Retrieves a student's profile, stages (pipeline tasks with subtasks), and standalone subtasks.
 */
export async function onRequestGet(context) {
  try {
    const user = await getAuthUser(context);
    if (!user) {
      return jsonError('Authentication required', 401);
    }

    const studentId = context.params.id;
    const student = await context.env.DB.prepare(
      'SELECT s.*, t.name AS template_name FROM students s LEFT JOIN templates t ON s.template_id = t.id WHERE s.id = ?'
    ).bind(studentId).first();

    if (!student) {
      return jsonError('Student not found', 404);
    }

    // Fetch student tasks (stages)
    const tasksRes = await context.env.DB.prepare(
      'SELECT * FROM student_tasks WHERE student_id = ? ORDER BY position ASC'
    ).bind(studentId).all();

    // Fetch all subtasks for this student with assigned user name joined
    const subtasksRes = await context.env.DB.prepare(`
      SELECT s.*, u.name AS assigned_user_name
      FROM student_subtasks s
      LEFT JOIN users u ON s.assigned_user_id = u.id
      WHERE s.student_id = ?
      ORDER BY s.position ASC
    `).bind(studentId).all();

    const tasksMap = new Map((tasksRes.results || []).map((t) => [t.id, t]));
    const subtasksMap = new Map((subtasksRes.results || []).map((s) => [s.id, s]));
    const todayStr = getTodayInTimezone(context.env.AGENCY_TIMEZONE || 'Europe/Rome');

    const allSubtasks = (subtasksRes.results || []).map((s) => {
      const is_open = evaluateIsOpen(s, tasksMap, subtasksMap, todayStr);
      const dueMath = calculateDueMath(s.deadline_date, s.duration_days, todayStr);
      const item = {
        ...s,
        is_open,
        due_days: dueMath.due_days,
        approximate_due_date: dueMath.approximate_due_date,
        approximate_days_remaining: dueMath.approximate_days_remaining,
      };
      item.deadline_status = formatDeadlineStatus(item);
      return item;
    });

    // Group non-standalone subtasks under their respective parent stages
    const stages = (tasksRes.results || []).map((task) => ({
      ...task,
      subtasks: allSubtasks.filter(
        (sub) => sub.student_task_id === task.id && !sub.is_standalone
      ),
    }));

    // Segregate standalone subtasks
    const standalone_subtasks = allSubtasks.filter((sub) => Boolean(sub.is_standalone));

    return jsonSuccess({
      student,
      stages,
      standalone_subtasks,
    }, 200);
  } catch (err) {
    return jsonError(err.message || 'Internal server error', 500);
  }
}

/**
 * DELETE /api/students/:id
 * Deletes a student and cascades deletion to all child tasks and subtasks (Admin only).
 */
export async function onRequestDelete(context) {
  try {
    const user = await getAuthUser(context);
    if (!user) {
      return jsonError('Authentication required', 401);
    }
    if (user.role !== 'admin') {
      return jsonError('Admin access required', 403);
    }

    const studentId = context.params.id;
    const student = await context.env.DB.prepare('SELECT id FROM students WHERE id = ?')
      .bind(studentId)
      .first();

    if (!student) {
      return jsonError('Student not found', 404);
    }

    // Atomic cascade deletion
    await context.env.DB.batch([
      context.env.DB.prepare('DELETE FROM student_subtasks WHERE student_id = ?').bind(studentId),
      context.env.DB.prepare('DELETE FROM student_tasks WHERE student_id = ?').bind(studentId),
      context.env.DB.prepare('DELETE FROM students WHERE id = ?').bind(studentId),
    ]);

    return jsonSuccess({ message: 'Student deleted successfully' }, 200);
  } catch (err) {
    return jsonError(err.message || 'Internal server error', 500);
  }
}

/**
 * PATCH /api/students/:id
 * Updates student details (Admin only). Enforces name uniqueness.
 */
export async function onRequestPatch(context) {
  try {
    const user = await getAuthUser(context);
    if (!user) {
      return jsonError('Authentication required', 401);
    }
    if (user.role !== 'admin') {
      return jsonError('Admin access required', 403);
    }

    const studentId = context.params.id;
    const student = await context.env.DB.prepare('SELECT id FROM students WHERE id = ?')
      .bind(studentId)
      .first();

    if (!student) {
      return jsonError('Student not found', 404);
    }

    const body = await parseJson(context.request);
    if (!body || typeof body.name !== 'string' || !body.name.trim()) {
      return jsonError('Student name is required', 400);
    }

    const name = body.name.trim();

    // Check duplicate student name across all other students (case-insensitive)
    const duplicate = await context.env.DB.prepare(
      'SELECT id FROM students WHERE name = ? COLLATE NOCASE AND id != ?'
    ).bind(name, studentId).first();

    if (duplicate) {
      return jsonError('A student with this name already exists', 409);
    }

    await context.env.DB.prepare(
      "UPDATE students SET name = ?, updated_at = datetime('now') WHERE id = ?"
    ).bind(name, studentId).run();

    const updated = await context.env.DB.prepare('SELECT * FROM students WHERE id = ?')
      .bind(studentId)
      .first();

    return jsonSuccess({ student: updated }, 200);
  } catch (err) {
    return jsonError(err.message || 'Internal server error', 500);
  }
}

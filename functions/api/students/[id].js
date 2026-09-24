/**
 * functions/api/students/[id].js
 *
 * GET /api/students/:id — View student details, stages, and standalone tasks
 * DELETE /api/students/:id — Delete student with cascade (Admin only)
 */

import { getAuthUser } from '../../_shared/auth.js';
import { jsonSuccess, jsonError } from '../../_shared/db.js';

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

    const allSubtasks = (subtasksRes.results || []).map((s) => {
      const is_open = s.computed_is_open === 1;
      const due_days = s.computed_due_days;
      return {
        ...s,
        is_open,
        due_days,
        deadline_status: s.is_completed ? 'Completed' : (!is_open ? 'not open yet' : (due_days <= 0 ? `${Math.abs(due_days)} days overdue` : `${due_days} days remaining`)),
      };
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
      tasks: stages, // Alias for comprehensive client compatibility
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

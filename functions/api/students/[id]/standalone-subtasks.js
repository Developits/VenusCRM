/**
 * functions/api/students/[id]/standalone-subtasks.js
 * POST /api/students/:id/standalone-subtasks
 *
 * Attaches an ad-hoc student-specific standalone subtask.
 * Standalone subtasks are never tied to any stage (student_task_id = NULL, is_standalone = 1).
 */

import { getAuthUser } from '../../../_shared/auth.js';
import { jsonSuccess, jsonError, parseJson, hasCircularDependency } from '../../../_shared/db.js';
import { generateId } from '../../../_shared/id.js';

export async function onRequestPost(context) {
  try {
    const user = await getAuthUser(context);
    if (!user) {
      return jsonError('Authentication required', 401);
    }

    const studentId = context.params.id;
    const student = await context.env.DB.prepare('SELECT id FROM students WHERE id = ?')
      .bind(studentId)
      .first();

    if (!student) {
      return jsonError('Student not found', 404);
    }

    const body = await parseJson(context.request);
    const {
      name,
      deadline_date,
      description = '',
      priority = 'green',
      assigned_user_id = null,
      duration_days = 1,
      dependency_type = 'none',
      dependency_task_id = null,
      dependency_subtask_id = null,
      opening_date = null,
      position = 999.0,
    } = body || {};

    if (!name || typeof name !== 'string' || !name.trim() || !deadline_date) {
      return jsonError('Name and deadline_date are required', 400);
    }

    if (duration_days !== undefined && duration_days !== null) {
      if (typeof duration_days !== 'number' || !Number.isInteger(duration_days) || duration_days < 1) {
        return jsonError('duration_days must be an integer >= 1', 400);
      }
    }
    const validDuration = duration_days !== undefined ? duration_days : 1;

    const validPriority = ['red', 'yellow', 'green'].includes(priority) ? priority : 'green';
    const validDepType = ['none', 'date', 'task', 'subtask'].includes(dependency_type) ? dependency_type : 'none';

    // Verify dependency ownership
    if (dependency_subtask_id) {
      const depSubtask = await context.env.DB.prepare(
        'SELECT id, student_id FROM student_subtasks WHERE id = ?'
      ).bind(dependency_subtask_id).first();

      if (!depSubtask || depSubtask.student_id !== studentId) {
        return jsonError('Dependency subtask does not belong to this student', 400);
      }
    }

    if (dependency_task_id) {
      const depTask = await context.env.DB.prepare(
        'SELECT id, student_id FROM student_tasks WHERE id = ?'
      ).bind(dependency_task_id).first();

      if (!depTask || depTask.student_id !== studentId) {
        return jsonError('Dependency task does not belong to this student', 400);
      }
    }

    const subtaskId = generateId();

    // Verify circular dependency
    if (validDepType === 'subtask' && dependency_subtask_id) {
      if (dependency_subtask_id === subtaskId) {
        return jsonError('Circular dependency detected', 400);
      }

      const existingRes = await context.env.DB.prepare(
        'SELECT id, dependency_type, dependency_subtask_id FROM student_subtasks WHERE student_id = ?'
      ).bind(studentId).all();
      const existingSubtasks = existingRes.results || [];

      const candidateSubtask = {
        id: subtaskId,
        dependency_type: 'subtask',
        dependency_subtask_id,
      };

      if (hasCircularDependency([...existingSubtasks, candidateSubtask])) {
        return jsonError('Circular dependency detected', 400);
      }
    }

    await context.env.DB.prepare(`
      INSERT INTO student_subtasks (
        id, student_id, student_task_id, template_subtask_id, is_standalone,
        name, description, priority, assigned_user_id, duration_days,
        dependency_type, dependency_task_id, dependency_subtask_id,
        opening_date, deadline_date, position, is_completed
      ) VALUES (
        ?, ?, NULL, NULL, 1,
        ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, 0
      )
    `).bind(
      subtaskId, studentId, name.trim(), description || '', validPriority, assigned_user_id,
      validDuration, validDepType, dependency_task_id, dependency_subtask_id,
      opening_date || null, deadline_date, position
    ).run();

    const created = await context.env.DB.prepare('SELECT * FROM student_subtasks WHERE id = ?')
      .bind(subtaskId)
      .first();

    return jsonSuccess({ subtask: created }, 201);
  } catch (err) {
    return jsonError(err.message || 'Internal server error', 500);
  }
}

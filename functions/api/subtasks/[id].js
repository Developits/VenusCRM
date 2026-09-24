/**
 * functions/api/subtasks/[id].js
 *
 * PATCH /api/subtasks/:id — Update subtask fields
 * DELETE /api/subtasks/:id — Delete subtask (cascade unblocks dependents)
 */

import { getAuthUser } from '../../_shared/auth.js';
import { jsonSuccess, jsonError, parseJson, hasCircularDependency } from '../../_shared/db.js';

/**
 * PATCH /api/subtasks/:id
 * Updates mutable fields of a student subtask (name, priority, deadline, assignee, etc.).
 */
export async function onRequestPatch(context) {
  try {
    const user = await getAuthUser(context);
    if (!user) {
      return jsonError('Authentication required', 401);
    }

    const subtaskId = context.params.id;
    const subtask = await context.env.DB.prepare('SELECT * FROM student_subtasks WHERE id = ?')
      .bind(subtaskId)
      .first();

    if (!subtask) {
      return jsonError('Subtask not found', 404);
    }

    const body = await parseJson(context.request);
    if (!body) {
      return jsonError('Invalid JSON body', 400);
    }

    if (body.duration_days !== undefined && body.duration_days !== null) {
      if (typeof body.duration_days !== 'number' || !Number.isInteger(body.duration_days) || body.duration_days < 1) {
        return jsonError('duration_days must be an integer >= 1', 400);
      }
    }
    const duration_days = body.duration_days !== undefined ? body.duration_days : subtask.duration_days;

    const name = body.name !== undefined ? String(body.name).trim() : subtask.name;
    const description = body.description !== undefined ? body.description : subtask.description;
    const priority = ['red', 'yellow', 'green'].includes(body.priority) ? body.priority : subtask.priority;
    const assigned_user_id = body.assigned_user_id !== undefined ? body.assigned_user_id : subtask.assigned_user_id;

    const dependency_type = ['none', 'date', 'task', 'subtask'].includes(body.dependency_type)
      ? body.dependency_type
      : subtask.dependency_type;
    const dependency_task_id = body.dependency_task_id !== undefined ? body.dependency_task_id : subtask.dependency_task_id;
    const dependency_subtask_id = body.dependency_subtask_id !== undefined ? body.dependency_subtask_id : subtask.dependency_subtask_id;
    const opening_date = body.opening_date !== undefined ? body.opening_date : subtask.opening_date;
    const deadline_date = body.deadline_date !== undefined ? body.deadline_date : subtask.deadline_date;
    const position = body.position !== undefined ? body.position : subtask.position;

    // Check circular dependencies if dependency_subtask_id is being changed
    const isDependencyChanging = body.dependency_subtask_id !== undefined &&
      body.dependency_subtask_id !== subtask.dependency_subtask_id;

    const targetDepSubtaskId = dependency_subtask_id;
    const targetDepType = dependency_type;

    if (isDependencyChanging && targetDepSubtaskId) {
      if (targetDepSubtaskId === subtaskId) {
        return jsonError('Circular dependency detected', 400);
      }

      const depCheck = await context.env.DB.prepare(
        'SELECT id, student_id FROM student_subtasks WHERE id = ?'
      ).bind(targetDepSubtaskId).first();

      if (!depCheck || depCheck.student_id !== subtask.student_id) {
        return jsonError('Dependency subtask does not belong to this student', 400);
      }

      const allSubsRes = await context.env.DB.prepare(
        'SELECT id, dependency_type, dependency_subtask_id FROM student_subtasks WHERE student_id = ?'
      ).bind(subtask.student_id).all();

      const candidateGraph = (allSubsRes.results || []).map((s) => {
        if (s.id === subtaskId) {
          return {
            ...s,
            dependency_type: targetDepType,
            dependency_subtask_id: targetDepSubtaskId,
          };
        }
        return s;
      });

      if (hasCircularDependency(candidateGraph)) {
        return jsonError('Circular dependency detected', 400);
      }
    }

    await context.env.DB.prepare(`
      UPDATE student_subtasks
      SET name = ?, description = ?, priority = ?, assigned_user_id = ?,
          duration_days = ?, dependency_type = ?, dependency_task_id = ?,
          dependency_subtask_id = ?, opening_date = ?, deadline_date = ?,
          position = ?, updated_at = datetime('now')
      WHERE id = ?
    `).bind(
      name, description, priority, assigned_user_id,
      duration_days, dependency_type, dependency_task_id,
      dependency_subtask_id, opening_date, deadline_date,
      position, subtaskId
    ).run();

    const updated = await context.env.DB.prepare('SELECT * FROM student_subtasks WHERE id = ?')
      .bind(subtaskId)
      .first();

    return jsonSuccess({ subtask: updated }, 200);
  } catch (err) {
    return jsonError(err.message || 'Internal server error', 500);
  }
}

/**
 * DELETE /api/subtasks/:id
 * Deletes a student subtask. Dependent downstream subtasks automatically unblock (Rule E2/E10).
 */
export async function onRequestDelete(context) {
  try {
    const user = await getAuthUser(context);
    if (!user) {
      return jsonError('Authentication required', 401);
    }

    const subtaskId = context.params.id;
    const subtask = await context.env.DB.prepare('SELECT id FROM student_subtasks WHERE id = ?')
      .bind(subtaskId)
      .first();

    if (!subtask) {
      return jsonError('Subtask not found', 404);
    }

    await context.env.DB.prepare('DELETE FROM student_subtasks WHERE id = ?')
      .bind(subtaskId)
      .run();

    return jsonSuccess({
      message: 'Subtask deleted',
      id: subtaskId,
    }, 200);
  } catch (err) {
    return jsonError(err.message || 'Internal server error', 500);
  }
}

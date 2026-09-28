/**
 * functions/api/instant-tasks/[id].js
 *
 * PATCH  /api/instant-tasks/:id — Update instant task fields
 * DELETE /api/instant-tasks/:id — Delete an instant task
 */

import { getAuthUser } from '../../_shared/auth.js';
import { jsonSuccess, jsonError, parseJson, calculateDueMath, getTodayInTimezone } from '../../_shared/db.js';

/**
 * PATCH /api/instant-tasks/:id
 * Updates mutable fields of an instant task: name, description, priority, assignee, duration_days.
 * If duration_days changes, deadline_date is recalculated based on task's start_date.
 */
export async function onRequestPatch(context) {
  const user = await getAuthUser(context);
  if (!user) return jsonError('Authentication required', 401);

  const taskId = context.params.id;
  if (!taskId) return jsonError('Task ID required', 400);

  const task = await context.env.DB.prepare('SELECT * FROM instant_tasks WHERE id = ?')
    .bind(taskId).first();
  if (!task) return jsonError('Instant task not found', 404);

  const body = await parseJson(context.request);
  if (!body) return jsonError('Invalid JSON body', 400);

  let name = task.name;
  if (body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim()) {
      return jsonError('Task name cannot be empty', 400);
    }
    name = body.name.trim();
  }

  const description = body.description !== undefined ? String(body.description).trim() : task.description;

  let priority = task.priority;
  if (body.priority !== undefined) {
    if (!['red', 'yellow', 'green'].includes(body.priority)) {
      return jsonError('Priority must be red, yellow, or green', 400);
    }
    priority = body.priority;
  }

  let assigned_user_id = task.assigned_user_id;
  if (body.assigned_user_id !== undefined) {
    const assignee = await context.env.DB.prepare('SELECT id FROM users WHERE id = ?')
      .bind(body.assigned_user_id).first();
    if (!assignee) return jsonError('Assignee not found', 404);
    assigned_user_id = body.assigned_user_id;
  }

  let duration_days = task.duration_days;
  let deadline_date = task.deadline_date;
  if (body.duration_days !== undefined && body.duration_days !== null) {
    const dur = Number(body.duration_days);
    if (!Number.isInteger(dur) || dur < 1) {
      return jsonError('duration_days must be an integer >= 1', 400);
    }
    duration_days = dur;
    const deadlineMs = Date.parse(task.start_date + 'T00:00:00Z') + dur * 86400000;
    deadline_date = new Date(deadlineMs).toISOString().slice(0, 10);
  }

  await context.env.DB.prepare(`
    UPDATE instant_tasks
    SET name = ?, description = ?, priority = ?, assigned_user_id = ?,
        duration_days = ?, deadline_date = ?, updated_at = datetime('now')
    WHERE id = ?
  `).bind(name, description, priority, assigned_user_id, duration_days, deadline_date, taskId).run();

  const updated = await context.env.DB.prepare(`
    SELECT it.*, u.name AS assignee_name
    FROM instant_tasks it
    LEFT JOIN users u ON it.assigned_user_id = u.id
    WHERE it.id = ?
  `).bind(taskId).first();

  const tz = context.env.AGENCY_TIMEZONE || 'Europe/Rome';
  const todayStr = getTodayInTimezone(tz);
  const dueMath = calculateDueMath(updated.deadline_date, updated.duration_days, todayStr);

  return jsonSuccess({
    task: {
      ...updated,
      due_days: dueMath.due_days,
      approximate_due_date: dueMath.approximate_due_date,
      approximate_days_remaining: dueMath.approximate_days_remaining,
    },
  });
}

/**
 * DELETE /api/instant-tasks/:id
 * Permanently removes an instant task.
 */
export async function onRequestDelete(context) {
  const user = await getAuthUser(context);
  if (!user) return jsonError('Authentication required', 401);

  const taskId = context.params.id;
  if (!taskId) return jsonError('Task ID required', 400);

  const task = await context.env.DB.prepare('SELECT * FROM instant_tasks WHERE id = ?')
    .bind(taskId).first();
  if (!task) return jsonError('Instant task not found', 404);

  await context.env.DB.prepare('DELETE FROM instant_tasks WHERE id = ?')
    .bind(taskId).run();

  return jsonSuccess({ message: 'Instant task deleted', id: taskId }, 200);
}

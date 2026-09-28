/**
 * functions/api/instant-tasks/[id]/toggle.js
 *
 * PATCH /api/instant-tasks/:id/toggle
 * Toggles is_completed on an instant task. No parent-task cascade needed
 * (instant tasks have no parent task or dependency chain).
 */

import { getAuthUser } from '../../../_shared/auth.js';
import { jsonSuccess, jsonError, calculateDueMath, getTodayInTimezone } from '../../../_shared/db.js';

export async function onRequestPatch(context) {
  const user = await getAuthUser(context);
  if (!user) return jsonError('Authentication required', 401);

  const taskId = context.params.id;
  if (!taskId) return jsonError('Task ID required', 400);

  const task = await context.env.DB.prepare('SELECT * FROM instant_tasks WHERE id = ?')
    .bind(taskId).first();
  if (!task) return jsonError('Instant task not found', 404);

  const newStatus = task.is_completed ? 0 : 1;
  const completedAt = newStatus ? new Date().toISOString() : null;

  await context.env.DB.prepare(`
    UPDATE instant_tasks
    SET is_completed = ?, completed_at = ?, updated_at = datetime('now')
    WHERE id = ?
  `).bind(newStatus, completedAt, taskId).run();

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

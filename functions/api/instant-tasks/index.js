/**
 * functions/api/instant-tasks/index.js
 *
 * GET  /api/instant-tasks — list all instant tasks with assignee names
 * POST /api/instant-tasks — create a new instant task
 *
 * Instant tasks are team-member-specific; never linked to a student.
 * They are always open (no dependency type), visible only on the TaskList page.
 */

import { getAuthUser } from '../../_shared/auth.js';
import { jsonSuccess, jsonError, parseJson, getTodayInTimezone, calculateDueMath } from '../../_shared/db.js';
import { generateId } from '../../_shared/id.js';

/**
 * GET /api/instant-tasks
 * Returns all instant tasks ordered by deadline_date ascending.
 */
export async function onRequestGet(context) {
  const user = await getAuthUser(context);
  if (!user) return jsonError('Authentication required', 401);

  const tz = context.env.AGENCY_TIMEZONE || 'Europe/Rome';
  const todayStr = getTodayInTimezone(tz);

  const { results } = await context.env.DB.prepare(`
    SELECT it.*, u.name AS assignee_name
    FROM instant_tasks it
    LEFT JOIN users u ON it.assigned_user_id = u.id
    ORDER BY it.deadline_date ASC
  `).all();

  const tasks = (results || []).map((task) => {
    const dueMath = calculateDueMath(task.deadline_date, task.duration_days, todayStr);
    return {
      ...task,
      due_days: dueMath.due_days,
      approximate_due_date: dueMath.approximate_due_date,
      approximate_days_remaining: dueMath.approximate_days_remaining,
    };
  });

  return jsonSuccess({ tasks });
}

/**
 * POST /api/instant-tasks
 * Creates a new instant task.
 * start_date defaults to today; deadline_date = start_date + duration_days.
 */
export async function onRequestPost(context) {
  const user = await getAuthUser(context);
  if (!user) return jsonError('Authentication required', 401);

  const body = await parseJson(context.request);
  const {
    name,
    description = '',
    priority = 'red',
    assigned_user_id,
    duration_days = 1,
  } = body || {};

  if (!name || typeof name !== 'string' || !name.trim())
    return jsonError('Name is required', 400);

  if (!assigned_user_id)
    return jsonError('Assignee is required', 400);

  const dur = Number(duration_days);
  if (!Number.isInteger(dur) || dur < 1)
    return jsonError('duration_days must be an integer >= 1', 400);

  const validPriority = ['red', 'yellow', 'green'].includes(priority) ? priority : 'red';

  // Verify assignee exists
  const assignee = await context.env.DB.prepare('SELECT id FROM users WHERE id = ?')
    .bind(assigned_user_id).first();
  if (!assignee) return jsonError('Assignee not found', 404);

  // Compute dates server-side using agency timezone
  const tz = context.env.AGENCY_TIMEZONE || 'Europe/Rome';
  const start_date = getTodayInTimezone(tz); // YYYY-MM-DD
  const deadlineMs = Date.parse(start_date + 'T00:00:00Z') + dur * 86400000;
  const deadline_date = new Date(deadlineMs).toISOString().slice(0, 10);

  const id = generateId();
  const creatorId = user.id || user.sub || null;
  await context.env.DB.prepare(`
    INSERT INTO instant_tasks
      (id, name, description, priority, assigned_user_id, duration_days, start_date, deadline_date, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(id, name.trim(), description || '', validPriority, assigned_user_id, dur, start_date, deadline_date, creatorId).run();

  const created = await context.env.DB.prepare(`
    SELECT it.*, u.name AS assignee_name
    FROM instant_tasks it
    LEFT JOIN users u ON it.assigned_user_id = u.id
    WHERE it.id = ?
  `).bind(id).first();

  const dueMath = calculateDueMath(created.deadline_date, created.duration_days, start_date);

  return jsonSuccess({
    task: {
      ...created,
      due_days: dueMath.due_days,
      approximate_due_date: dueMath.approximate_due_date,
      approximate_days_remaining: dueMath.approximate_days_remaining,
    },
  }, 201);
}

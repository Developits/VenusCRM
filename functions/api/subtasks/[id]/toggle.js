/**
 * functions/api/subtasks/[id]/toggle.js
 * PATCH /api/subtasks/:id/toggle
 * Venus CRM — Subtask Completion Toggle & Cascade Endpoint
 * Toggles is_completed, auto-completes/reverts parent task, cascades dependencies.
 */

import { getAuthUser } from '../../../_shared/auth.js';
import {
  jsonSuccess,
  jsonError,
  calculateDueMath,
  formatDeadlineStatus,
  evaluateIsOpen,
  sortStudentSubtasks,
  getTodayInTimezone,
  updateComputedColumns,
} from '../../../_shared/db.js';

export async function onRequestPatch(context) {
  const { request, env, params } = context;

  // 1. Authenticate user
  const user = await getAuthUser(context);
  if (!user) {
    return jsonError('Authentication required', 401);
  }

  const subtaskId = params.id;
  if (!subtaskId) {
    return jsonError('Subtask ID required', 400);
  }

  try {
    // 2. Fetch target subtask
    const subtask = await env.DB.prepare('SELECT * FROM student_subtasks WHERE id = ?')
      .bind(subtaskId)
      .first();

    if (!subtask) {
      return jsonError('Subtask not found', 404);
    }

    // 3. Determine new completion status (supports optional body payload or standard flip)
    let body = {};
    try {
      body = await request.json();
    } catch {
      // Empty body is standard for toggle
    }

    let newStatus;
    if (body && typeof body.is_completed !== 'undefined') {
      newStatus = body.is_completed ? 1 : 0;
    } else {
      newStatus = subtask.is_completed ? 0 : 1;
    }

    const todayStr = getTodayInTimezone(env.AGENCY_TIMEZONE || 'Europe/Rome');

    // Guard against completing an unopened subtask
    if (newStatus === 1) {
      const [studentTasksRes, studentSubtasksRes] = await Promise.all([
        env.DB.prepare('SELECT id, is_completed FROM student_tasks WHERE student_id = ?').bind(subtask.student_id).all(),
        env.DB.prepare('SELECT id, is_completed, dependency_type, dependency_task_id, dependency_subtask_id, opening_date FROM student_subtasks WHERE student_id = ?').bind(subtask.student_id).all(),
      ]);

      const tasksMap = new Map((studentTasksRes.results || []).map((t) => [t.id, t]));
      const subtasksMap = new Map((studentSubtasksRes.results || []).map((s) => [s.id, s]));

      const isOpen = evaluateIsOpen(subtask, tasksMap, subtasksMap, todayStr);
      if (!isOpen) {
        return jsonError('Cannot complete this task — it is not open yet.', 409);
      }
    }

    // R12: Guard against unchecking if a dependent subtask is already completed
    if (newStatus === 0) {
      const blockingDependent = await env.DB.prepare(
        'SELECT id, name FROM student_subtasks WHERE dependency_subtask_id = ? AND is_completed = 1'
      ).bind(subtaskId).first();

      if (blockingDependent) {
        return jsonError(
          `Cannot uncheck — '${blockingDependent.name}' depends on this and is already completed. Uncheck it first.`,
          409
        );
      }
    }

    const completedAt = newStatus ? new Date().toISOString() : null;

    // 4. Inspect siblings and determine parent task auto-completion
    const statements = [];

    // Statement: update target subtask
    statements.push(
      env.DB.prepare(`
        UPDATE student_subtasks 
        SET is_completed = ?, completed_at = ?, updated_at = datetime('now')
        WHERE id = ?
      `).bind(newStatus, completedAt, subtaskId)
    );

    let willCompleteParent = false;
    if (subtask.student_task_id) {
      const siblingsRes = await env.DB.prepare(
        'SELECT id, is_completed FROM student_subtasks WHERE student_task_id = ?'
      )
        .bind(subtask.student_task_id)
        .all();

      const siblings = siblingsRes.results || [];
      willCompleteParent = siblings.every((s) => {
        if (s.id === subtaskId) {
          return Boolean(newStatus);
        }
        return Boolean(s.is_completed);
      });

      if (willCompleteParent) {
        statements.push(
          env.DB.prepare(`
            UPDATE student_tasks 
            SET is_completed = 1, completed_at = ?, updated_at = datetime('now')
            WHERE id = ?
          `).bind(completedAt, subtask.student_task_id)
        );
      } else {
        statements.push(
          env.DB.prepare(`
            UPDATE student_tasks 
            SET is_completed = 0, completed_at = NULL, updated_at = datetime('now')
            WHERE id = ?
          `).bind(subtask.student_task_id)
        );
      }
    }

    // 5. Execute atomic transaction
    await env.DB.batch(statements);

    // Refresh computed columns in D1
    await updateComputedColumns(env.DB, subtask.student_id, todayStr);

    // 6. Query updated subtask and parent task records
    const updatedSubtask = await env.DB.prepare(`
      SELECT ss.*, u.name as assignee_name
      FROM student_subtasks ss
      LEFT JOIN users u ON ss.assigned_user_id = u.id
      WHERE ss.id = ?
    `)
      .bind(subtaskId)
      .first();

    let parentTask = null;
    if (subtask.student_task_id) {
      parentTask = await env.DB.prepare('SELECT * FROM student_tasks WHERE id = ?')
        .bind(subtask.student_task_id)
        .first();
    }

    // 7. Calculate updated student data with newly cascaded dependencies
    const studentTasksRes = await env.DB.prepare('SELECT * FROM student_tasks WHERE student_id = ?')
      .bind(subtask.student_id)
      .all();
    const studentSubtasksRes = await env.DB.prepare(`
      SELECT ss.*, u.name as assignee_name
      FROM student_subtasks ss
      LEFT JOIN users u ON ss.assigned_user_id = u.id
      WHERE ss.student_id = ?
      ORDER BY ss.position ASC
    `)
      .bind(subtask.student_id)
      .all();

    const tasksMap = new Map();
    for (const t of studentTasksRes.results || []) {
      tasksMap.set(t.id, t);
    }

    const subtasksMap = new Map();
    for (const s of studentSubtasksRes.results || []) {
      subtasksMap.set(s.id, s);
    }

    const enrichedSubtasks = (studentSubtasksRes.results || []).map((s) => {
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

    const sortedSubtasks = sortStudentSubtasks(enrichedSubtasks);

    // 8. Return comprehensive envelope
    return jsonSuccess({
      subtask: updatedSubtask,
      parent_task: parentTask,
      student_id: subtask.student_id,
      student: {
        id: subtask.student_id,
        subtasks: sortedSubtasks,
      },
    });
  } catch (err) {
    return jsonError(err.message || 'Failed to toggle subtask', 500);
  }
}

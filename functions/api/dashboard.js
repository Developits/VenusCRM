/**
 * functions/api/dashboard.js
 * GET /api/dashboard
 * Venus CRM — Urgency-Ranked Dashboard API Endpoint
 *
 * R7: Agency timezone support via getTodayInTimezone.
 * R16: SQL-level pagination (?page, ?limit) and sorting via stored computed columns,
 *      in-memory slice ranking, and Cache-Control: max-age=60.
 */

import { getAuthUser } from '../_shared/auth.js';
import {
  jsonSuccess,
  jsonError,
  calculateDueMath,
  formatDeadlineStatus,
  evaluateIsOpen,
  rankStudents,
  getTodayInTimezone,
} from '../_shared/db.js';

export async function onRequestGet(context) {
  const { request, env } = context;

  // 1. Authenticate user
  const user = await getAuthUser(context);
  if (!user) {
    return jsonError('Authentication required', 401);
  }

  // 2. Parse query parameters
  const url = new URL(request.url);
  const todayStr = url.searchParams.get('today') || getTodayInTimezone(env.AGENCY_TIMEZONE || 'Europe/Rome');

  let page = parseInt(url.searchParams.get('page'), 10);
  if (isNaN(page) || page < 1) page = 1;

  let limit = parseInt(url.searchParams.get('limit'), 10);
  if (isNaN(limit) || limit < 1) limit = 25;

  const offset = (page - 1) * limit;

  try {
    // 3. SQL-level ordering & pagination using stored computed columns
    const paginationSql = `
      SELECT 
        s.id,
        CASE
          WHEN COUNT(CASE WHEN ss.computed_is_open = 1 AND ss.is_completed = 0 THEN 1 END) > 0 THEN 1
          WHEN COUNT(CASE WHEN ss.computed_is_open = 0 AND ss.is_completed = 0 THEN 1 END) > 0 THEN 2
          ELSE 3
        END AS tier,
        MIN(CASE WHEN ss.computed_is_open = 1 AND ss.is_completed = 0 THEN ss.computed_due_days END) AS min_due,
        MIN(CASE WHEN ss.computed_is_open = 0 AND ss.is_completed = 0 THEN COALESCE(ss.opening_date, ss.deadline_date) END) AS earliest_open,
        s.name
      FROM students s
      LEFT JOIN student_subtasks ss ON ss.student_id = s.id
      GROUP BY s.id
      ORDER BY 
        tier ASC,
        CASE WHEN min_due IS NULL THEN 1 ELSE 0 END ASC,
        min_due ASC,
        earliest_open ASC,
        s.name COLLATE NOCASE ASC
      LIMIT ? OFFSET ?
    `;

    const paginatedRows = await env.DB.prepare(paginationSql).bind(limit, offset).all();
    const studentRows = paginatedRows.results || [];

    if (studentRows.length === 0) {
      return jsonSuccess({ students: [] }, 200, { 'Cache-Control': 'max-age=60' });
    }

    const studentIds = studentRows.map((r) => r.id);
    const placeholders = studentIds.map(() => '?').join(',');

    // 4. Hydration Query for Paginated Slice
    const sql = `
      SELECT 
        s.id AS student_id,
        s.name AS student_name,
        s.template_id,
        s.academic_year,
        s.created_at AS student_created_at,
        s.updated_at AS student_updated_at,
        t.name AS template_name,
        st.id AS student_task_id,
        st.name AS task_name,
        st.position AS task_position,
        st.is_completed AS task_is_completed,
        st.completed_at AS task_completed_at,
        ss.id AS subtask_id,
        ss.name AS subtask_name,
        ss.description AS subtask_description,
        ss.priority,
        ss.assigned_user_id,
        u.name AS assignee_name,
        ss.duration_days,
        ss.dependency_type,
        ss.dependency_task_id,
        ss.dependency_subtask_id,
        ss.opening_date,
        ss.deadline_date,
        ss.position AS subtask_position,
        ss.is_completed AS subtask_is_completed,
        ss.completed_at AS subtask_completed_at,
        ss.is_standalone
      FROM students s
      LEFT JOIN templates t ON s.template_id = t.id
      LEFT JOIN student_subtasks ss ON ss.student_id = s.id
      LEFT JOIN student_tasks st ON ss.student_task_id = st.id
      LEFT JOIN users u ON ss.assigned_user_id = u.id
      WHERE s.id IN (${placeholders})
      ORDER BY s.id, ss.position ASC
    `;

    const queryResult = await env.DB.prepare(sql).bind(...studentIds).all();
    const rows = queryResult.results || [];

    // 5. In-Memory Aggregation for the slice
    const studentsMap = new Map();
    for (const sr of studentRows) {
      studentsMap.set(sr.id, {
        id: sr.id,
        name: sr.name,
        template_id: null,
        template_name: null,
        academic_year: null,
        created_at: null,
        updated_at: null,
        subtasks: [],
      });
    }

    const tasksMap = new Map();
    const subtasksMap = new Map();
    const rawSubtasksList = [];

    for (const row of rows) {
      const student = studentsMap.get(row.student_id);
      if (student) {
        student.name = row.student_name;
        student.template_id = row.template_id;
        student.template_name = row.template_name || null;
        student.academic_year = row.academic_year || null;
        student.created_at = row.student_created_at;
        student.updated_at = row.student_updated_at;
      }

      // Record stage task metadata if row represents a stage subtask
      if (row.student_task_id && !tasksMap.has(row.student_task_id)) {
        tasksMap.set(row.student_task_id, {
          id: row.student_task_id,
          name: row.task_name,
          position: row.task_position,
          is_completed: row.task_is_completed,
          completed_at: row.task_completed_at,
        });
      }

      // Record subtask
      if (row.subtask_id) {
        const subtaskItem = {
          id: row.subtask_id,
          student_id: row.student_id,
          student_task_id: row.student_task_id,
          task_name: row.task_name || null,
          name: row.subtask_name,
          description: row.subtask_description,
          priority: row.priority || 'green',
          assigned_user_id: row.assigned_user_id,
          assignee_name: row.assignee_name || null,
          assigned_user_name: row.assignee_name || null,
          duration_days: row.duration_days || 1,
          dependency_type: row.dependency_type || 'none',
          dependency_task_id: row.dependency_task_id || null,
          dependency_subtask_id: row.dependency_subtask_id || null,
          opening_date: row.opening_date || null,
          deadline_date: row.deadline_date,
          position: row.subtask_position || 0,
          is_completed: row.subtask_is_completed ? 1 : 0,
          completed_at: row.subtask_completed_at || null,
          is_standalone: row.is_standalone ? 1 : 0,
        };

        subtasksMap.set(row.subtask_id, subtaskItem);
        rawSubtasksList.push(subtaskItem);
      }
    }

    // 6. Dynamic Computation
    for (const subtask of rawSubtasksList) {
      const is_open = evaluateIsOpen(subtask, tasksMap, subtasksMap, todayStr);
      const dueMath = calculateDueMath(subtask.deadline_date, subtask.duration_days, todayStr);

      const enriched = {
        ...subtask,
        is_open,
        due_days: dueMath.due_days,
        approximate_due_date: dueMath.approximate_due_date,
        approximate_days_remaining: dueMath.approximate_days_remaining,
      };

      enriched.deadline_status = formatDeadlineStatus(enriched);

      const student = studentsMap.get(subtask.student_id);
      if (student) {
        student.subtasks.push(enriched);
      }
    }

    // 7. Execute Multi-Tier Student Ranking (§6.3) & Subtask Sorting (§6.4) on slice
    const studentsArray = Array.from(studentsMap.values());
    const rankedStudents = rankStudents(studentsArray, todayStr);

    return jsonSuccess(
      { students: rankedStudents },
      200,
      { 'Cache-Control': 'max-age=60' }
    );
  } catch (err) {
    return jsonError(err.message || 'Failed to fetch dashboard data', 500);
  }
}

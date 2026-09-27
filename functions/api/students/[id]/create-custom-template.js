/**
 * functions/api/students/[id]/create-custom-template.js
 * POST /api/students/:id/create-custom-template
 *
 * Builds a brand-new custom template from scratch and binds it to the student.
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
    const student = await context.env.DB.prepare('SELECT * FROM students WHERE id = ?')
      .bind(studentId)
      .first();

    if (!student) {
      return jsonError('Student not found', 404);
    }

    const body = await parseJson(context.request);
    const { name, description = '', tasks = [], academic_year } = body || {};

    if (!name || typeof name !== 'string' || !name.trim()) {
      return jsonError('Template name is required', 400);
    }

    const trimmedName = name.trim();
    const dup = await context.env.DB.prepare(
      "SELECT id FROM templates WHERE LOWER(name) = LOWER(?) AND archived_at IS NULL"
    ).bind(trimmedName).first();
    if (dup) {
      return jsonError(`A template named "${trimmedName}" already exists.`, 409);
    }

    const academicYear = academic_year !== undefined && academic_year !== null && !isNaN(Number(academic_year))
      ? parseInt(academic_year, 10)
      : (student.academic_year || null);

    // Circular dependency detection (Rule E3)
    const allSubtasks = tasks.flatMap((t) => t.subtasks || []);
    if (hasCircularDependency(allSubtasks)) {
      return jsonError('Circular dependency detected', 400);
    }

    const templateId = generateId();
    const statements = [];

    // 1. Create new template
    statements.push(
      context.env.DB.prepare(`
        INSERT INTO templates (id, name, description, created_by, version)
        VALUES (?, ?, ?, ?, 1)
      `).bind(templateId, name.trim(), description || '', user.sub)
    );

    // 2. Remove any previous non-standalone tasks/subtasks for this student
    statements.push(
      context.env.DB.prepare('DELETE FROM student_subtasks WHERE student_id = ? AND is_standalone = 0')
        .bind(studentId)
    );
    statements.push(
      context.env.DB.prepare('DELETE FROM student_tasks WHERE student_id = ?')
        .bind(studentId)
    );

    // 3. Update student's template_id and academic_year
    statements.push(
      context.env.DB.prepare("UPDATE students SET template_id = ?, academic_year = COALESCE(?, academic_year), updated_at = datetime('now') WHERE id = ?")
        .bind(templateId, academicYear, studentId)
    );

    // 4. Map task and subtask IDs
    const templateTaskMap = new Map();
    const templateSubtaskMap = new Map();
    const studentTaskMap = new Map();
    const studentSubtaskMap = new Map();

    for (let i = 0; i < tasks.length; i++) {
      const task = tasks[i];
      const origTaskId = task.id || `task_${i}`;
      templateTaskMap.set(origTaskId, generateId());
      studentTaskMap.set(origTaskId, generateId());

      const subtasks = task.subtasks || [];
      for (let j = 0; j < subtasks.length; j++) {
        const sub = subtasks[j];
        const origSubId = sub.id || `sub_${i}_${j}`;
        templateSubtaskMap.set(origSubId, generateId());
        studentSubtaskMap.set(origSubId, generateId());
      }
    }

    // 5. Insert template_tasks and student_tasks
    for (let i = 0; i < tasks.length; i++) {
      const task = tasks[i];
      const origTaskId = task.id || `task_${i}`;
      const ttkId = templateTaskMap.get(origTaskId);
      const stkId = studentTaskMap.get(origTaskId);
      const position = task.position !== undefined ? task.position : i + 1;

      // Master template task
      statements.push(
        context.env.DB.prepare(`
          INSERT INTO template_tasks (id, template_id, name, description, position)
          VALUES (?, ?, ?, ?, ?)
        `).bind(ttkId, templateId, task.name, task.description || '', position)
      );

      // Student task instance
      statements.push(
        context.env.DB.prepare(`
          INSERT INTO student_tasks (id, student_id, template_task_id, name, description, position, is_completed)
          VALUES (?, ?, ?, ?, ?, ?, 0)
        `).bind(stkId, studentId, ttkId, task.name, task.description || '', position)
      );

      // Subtasks
      const subtasks = task.subtasks || [];
      for (let j = 0; j < subtasks.length; j++) {
        const sub = subtasks[j];
        const origSubId = sub.id || `sub_${i}_${j}`;
        const tsbId = templateSubtaskMap.get(origSubId);
        const ssbId = studentSubtaskMap.get(origSubId);
        const subPos = sub.position !== undefined ? sub.position : j + 1;

        // Dependencies mapped
        const depTmplTaskId = sub.dependency_task_id ? (templateTaskMap.get(sub.dependency_task_id) || null) : null;
        const depTmplSubtaskId = sub.dependency_subtask_id ? (templateSubtaskMap.get(sub.dependency_subtask_id) || null) : null;
        const depStudTaskId = sub.dependency_task_id ? (studentTaskMap.get(sub.dependency_task_id) || null) : null;
        const depStudSubtaskId = sub.dependency_subtask_id ? (studentSubtaskMap.get(sub.dependency_subtask_id) || null) : null;

        // Master template subtask
        statements.push(
          context.env.DB.prepare(`
            INSERT INTO template_subtasks
            (id, template_task_id, name, description, priority, assigned_user_id, duration_days, dependency_type, dependency_task_id, dependency_subtask_id, opening_date, deadline_date, position)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).bind(
            tsbId, ttkId, sub.name, sub.description || '', sub.priority || 'green',
            sub.assigned_user_id || null, sub.duration_days || 1, sub.dependency_type || 'none',
            depTmplTaskId, depTmplSubtaskId, sub.opening_date || null, sub.deadline_date || `${academicYear || new Date().getFullYear()}-12-31`, subPos
          )
        );

        const effectiveYear = academicYear || new Date().getFullYear();
        let deadlineDate = `${effectiveYear}-12-31`;
        if (sub.deadline_date) {
          deadlineDate = sub.deadline_date.length === 5 ? `${effectiveYear}-${sub.deadline_date}` : sub.deadline_date;
        }
        let openingDate = null;
        if (sub.opening_date) {
          openingDate = sub.opening_date.length === 5 ? `${effectiveYear}-${sub.opening_date}` : sub.opening_date;
        }

        // Student subtask instance
        statements.push(
          context.env.DB.prepare(`
            INSERT INTO student_subtasks
            (id, student_id, student_task_id, template_subtask_id, is_standalone, name, description, priority, assigned_user_id, duration_days, dependency_type, dependency_task_id, dependency_subtask_id, opening_date, deadline_date, position, is_completed)
            VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
          `).bind(
            ssbId, studentId, stkId, tsbId, sub.name, sub.description || '',
            sub.priority || 'green', sub.assigned_user_id || null, sub.duration_days || 1,
            sub.dependency_type || 'none', depStudTaskId, depStudSubtaskId,
            openingDate, deadlineDate, subPos
          )
        );
      }
    }

    // Execute atomic batch
    await context.env.DB.batch(statements);

    return jsonSuccess({
      template_id: templateId,
      student_id: studentId,
    }, 201);
  } catch (err) {
    return jsonError(err.message || 'Internal server error', 500);
  }
}

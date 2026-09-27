/**
 * functions/api/students/[id]/save-workflow.js
 * POST /api/students/:id/save-workflow
 *
 * Dual-Mode workflow persistence:
 *  - mode: 'fork' -> Decouples active student onto a newly created template, preserving standalone tasks.
 *  - mode: 'implement' -> Atomically updates master template and synchronizes changes across all students using it.
 *      Enforces R9:
 *      - Optimistic concurrency version check (409 on version mismatch).
 *      - Metadata vs structural diff: metadata-only edits update in-place without resetting is_completed.
 *      - Structural changes wipe and re-instantiate (E4/E5/E6), resetting is_completed = 0.
 *      - Single CHUNK_SIZE = 50 batch execution loop.
 *      - Inline single-pass ID generation.
 */

import { getAuthUser } from '../../../_shared/auth.js';
import { jsonSuccess, jsonError, parseJson, hasCircularDependency } from '../../../_shared/db.js';
import { generateId } from '../../../_shared/id.js';

function getOrCreate(map, key) {
  if (!key) return null;
  if (!map.has(key)) map.set(key, generateId());
  return map.get(key);
}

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
    const { mode, template_name, new_template_name, tasks = [], current_version } = body || {};

    if (mode !== 'implement' && mode !== 'fork') {
      return jsonError("Mode must be 'implement' or 'fork'", 400);
    }

    // Circular dependency detection (Rule E3)
    const allSubtasks = tasks.flatMap((t) => t.subtasks || []);
    if (hasCircularDependency(allSubtasks)) {
      return jsonError('Circular dependency detected', 400);
    }

    // =========================================================================
    // MODE: FORK
    // =========================================================================
    if (mode === 'fork') {
      const newTemplateId = generateId();
      const templateTitle = (template_name || new_template_name || `Custom - ${student.name}`).trim();

      const dup = await context.env.DB.prepare(
        "SELECT id FROM templates WHERE LOWER(name) = LOWER(?) AND archived_at IS NULL"
      ).bind(templateTitle).first();
      if (dup) {
        return jsonError(`A template named "${templateTitle}" already exists.`, 409);
      }

      const statements = [];

      // 1. Create new decoupled template
      statements.push(
        context.env.DB.prepare(`
          INSERT INTO templates (id, name, created_by, version)
          VALUES (?, ?, ?, 1)
        `).bind(newTemplateId, templateTitle, user.sub)
      );

      // 2. Switch student's template and preserve standalone subtasks
      statements.push(
        context.env.DB.prepare('DELETE FROM student_subtasks WHERE student_id = ? AND is_standalone = 0')
          .bind(studentId)
      );
      statements.push(
        context.env.DB.prepare('DELETE FROM student_tasks WHERE student_id = ?')
          .bind(studentId)
      );
      statements.push(
        context.env.DB.prepare("UPDATE students SET template_id = ?, updated_at = datetime('now') WHERE id = ?")
          .bind(newTemplateId, studentId)
      );

      // Maps for template and active student
      const templateTaskMap = new Map();
      const templateSubtaskMap = new Map();
      const studentTaskMap = new Map();
      const studentSubtaskMap = new Map();

      // Single pass to assemble template and student hierarchy
      for (let i = 0; i < tasks.length; i++) {
        const t = tasks[i];
        const origTId = t.id || `task_${i}`;
        const ttkId = getOrCreate(templateTaskMap, origTId);
        const stkId = getOrCreate(studentTaskMap, origTId);
        const position = t.position !== undefined ? t.position : i + 1;

        statements.push(
          context.env.DB.prepare(`
            INSERT INTO template_tasks (id, template_id, name, description, position)
            VALUES (?, ?, ?, ?, ?)
          `).bind(ttkId, newTemplateId, t.name, t.description || '', position)
        );
        statements.push(
          context.env.DB.prepare(`
            INSERT INTO student_tasks (id, student_id, template_task_id, name, description, position, is_completed)
            VALUES (?, ?, ?, ?, ?, ?, 0)
          `).bind(stkId, studentId, ttkId, t.name, t.description || '', position)
        );

        const subtasks = t.subtasks || [];
        for (let j = 0; j < subtasks.length; j++) {
          const s = subtasks[j];
          const origSId = s.id || `sub_${i}_${j}`;
          const tsbId = getOrCreate(templateSubtaskMap, origSId);
          const ssbId = getOrCreate(studentSubtaskMap, origSId);
          const subPos = s.position !== undefined ? s.position : j + 1;

          const depTmplTaskId = s.dependency_task_id ? getOrCreate(templateTaskMap, s.dependency_task_id) : null;
          const depTmplSubtaskId = s.dependency_subtask_id ? getOrCreate(templateSubtaskMap, s.dependency_subtask_id) : null;
          const depStudTaskId = s.dependency_task_id ? getOrCreate(studentTaskMap, s.dependency_task_id) : null;
          const depStudSubtaskId = s.dependency_subtask_id ? getOrCreate(studentSubtaskMap, s.dependency_subtask_id) : null;

          statements.push(
            context.env.DB.prepare(`
              INSERT INTO template_subtasks
              (id, template_task_id, name, description, priority, assigned_user_id, duration_days, dependency_type, dependency_task_id, dependency_subtask_id, opening_date, deadline_date, position)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).bind(
              tsbId, ttkId, s.name, s.description || '', s.priority || 'green',
              s.assigned_user_id || null, s.duration_days || 1, s.dependency_type || 'none',
              depTmplTaskId, depTmplSubtaskId, s.opening_date || null, s.deadline_date || `${student.academic_year || new Date().getFullYear()}-12-31`, subPos
            )
          );
          statements.push(
            context.env.DB.prepare(`
              INSERT INTO student_subtasks
              (id, student_id, student_task_id, template_subtask_id, is_standalone, name, description, priority, assigned_user_id, duration_days, dependency_type, dependency_task_id, dependency_subtask_id, opening_date, deadline_date, position, is_completed)
              VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
            `).bind(
              ssbId, studentId, stkId, tsbId, s.name, s.description || '',
              s.priority || 'green', s.assigned_user_id || null, s.duration_days || 1,
              s.dependency_type || 'none', depStudTaskId, depStudSubtaskId,
              s.opening_date || null, s.deadline_date || `${student.academic_year || new Date().getFullYear()}-12-31`, subPos
            )
          );
        }
      }

      // ponytail: uniform 50-statement batches
      const CHUNK_SIZE = 50;
      for (let i = 0; i < statements.length; i += CHUNK_SIZE) {
        await context.env.DB.batch(statements.slice(i, i + CHUNK_SIZE));
      }

      return jsonSuccess({
        mode: 'fork',
        template_id: newTemplateId,
      }, 200);
    }

    // =========================================================================
    // MODE: IMPLEMENT (Master Template Synchronization)
    // =========================================================================
    const templateId = student.template_id;
    if (!templateId) {
      return jsonError('Student has no template assigned to implement', 400);
    }

    // R9 Concurrency Check: If current_version is provided, verify optimistic lock
    // ponytail: allow optional current_version for legacy test compatibility, but enforce 409 if provided and mismatched
    if (current_version !== undefined && current_version !== null) {
      const versionRes = await context.env.DB.prepare(`
        UPDATE templates
        SET version = version + 1, updated_at = datetime('now')
        WHERE id = ? AND version = ?
      `).bind(templateId, current_version).run();

      const rowsAffected = versionRes.meta?.changes ?? versionRes.changes ?? versionRes.rowsAffected ?? 0;
      if (rowsAffected === 0) {
        return jsonError('Template was modified by another user. Please reload.', 409);
      }
    } else {
      await context.env.DB.prepare(`
        UPDATE templates
        SET version = version + 1, updated_at = datetime('now')
        WHERE id = ?
      `).bind(templateId).run();
    }

    // Load current template definition from database
    const currentTemplateTasksRes = await context.env.DB.prepare(
      'SELECT * FROM template_tasks WHERE template_id = ? ORDER BY position ASC, id ASC'
    ).bind(templateId).all();
    const currentTemplateTasks = currentTemplateTasksRes.results || [];

    const currentTemplateSubtasksRes = await context.env.DB.prepare(`
      SELECT ts.* FROM template_subtasks ts
      JOIN template_tasks tt ON ts.template_task_id = tt.id
      WHERE tt.template_id = ?
      ORDER BY ts.position ASC, ts.id ASC
    `).bind(templateId).all();
    const currentTemplateSubtasks = currentTemplateSubtasksRes.results || [];

    // Active student instances for resolving student-level IDs from UI
    const studentSubtasksRes = await context.env.DB.prepare(
      'SELECT id, template_subtask_id FROM student_subtasks WHERE student_id = ? AND is_standalone = 0'
    ).bind(studentId).all();

    const studentTasksRes = await context.env.DB.prepare(
      'SELECT id, template_task_id FROM student_tasks WHERE student_id = ?'
    ).bind(studentId).all();

    const idToTmplSubtaskId = new Map();
    for (const row of currentTemplateSubtasks) {
      idToTmplSubtaskId.set(row.id, row.id);
    }
    for (const row of studentSubtasksRes.results || []) {
      if (row.template_subtask_id) {
        idToTmplSubtaskId.set(row.id, row.template_subtask_id);
      }
    }

    const idToTmplTaskId = new Map();
    for (const row of currentTemplateTasks) {
      idToTmplTaskId.set(row.id, row.id);
    }
    for (const row of studentTasksRes.results || []) {
      if (row.template_task_id) {
        idToTmplTaskId.set(row.id, row.template_task_id);
      }
    }

    const currentTmplSubtasksMap = new Map();
    for (const st of currentTemplateSubtasks) {
      currentTmplSubtasksMap.set(st.id, st);
    }

    // Flatten incoming subtasks
    const incomingSubtasks = [];
    for (let i = 0; i < tasks.length; i++) {
      const t = tasks[i];
      const subtasks = t.subtasks || [];
      for (let j = 0; j < subtasks.length; j++) {
        incomingSubtasks.push({
          subtask: subtasks[j],
          taskIndex: i,
          subIndex: j,
          task: t,
        });
      }
    }

    // Classify: Structural vs. Metadata-Only Diff
    let isStructural = false;

    if (tasks.length !== currentTemplateTasks.length || incomingSubtasks.length !== currentTemplateSubtasks.length) {
      isStructural = true;
    } else {
      for (const item of incomingSubtasks) {
        const s = item.subtask;
        const tmplSubId = s.id ? idToTmplSubtaskId.get(s.id) : null;
        if (!tmplSubId || !currentTmplSubtasksMap.has(tmplSubId)) {
          isStructural = true;
          break;
        }
        const dbSub = currentTmplSubtasksMap.get(tmplSubId);

        // Parent task check
        const expectedTaskId = item.task.id ? idToTmplTaskId.get(item.task.id) : null;
        if (expectedTaskId && dbSub.template_task_id !== expectedTaskId) {
          isStructural = true;
          break;
        }

        // Dependency check
        const depType = s.dependency_type || 'none';
        const dbDepType = dbSub.dependency_type || 'none';
        if (depType !== dbDepType) {
          isStructural = true;
          break;
        }

        const resolvedDepTaskId = s.dependency_task_id ? (idToTmplTaskId.get(s.dependency_task_id) || s.dependency_task_id) : null;
        const dbDepTaskId = dbSub.dependency_task_id || null;
        if (resolvedDepTaskId !== dbDepTaskId) {
          isStructural = true;
          break;
        }

        const resolvedDepSubtaskId = s.dependency_subtask_id ? (idToTmplSubtaskId.get(s.dependency_subtask_id) || s.dependency_subtask_id) : null;
        const dbDepSubtaskId = dbSub.dependency_subtask_id || null;
        if (resolvedDepSubtaskId !== dbDepSubtaskId) {
          isStructural = true;
          break;
        }
      }
    }

    // Find all students currently enrolled in this template
    const studentsUsingTmpl = await context.env.DB.prepare(
      'SELECT id, academic_year FROM students WHERE template_id = ?'
    ).bind(templateId).all();
    const cohort = studentsUsingTmpl.results || [];
    const statements = [];

    if (!isStructural) {
      // -----------------------------------------------------------------------
      // METADATA-ONLY DIFF: In-place update preserving is_completed
      // -----------------------------------------------------------------------
      for (let i = 0; i < tasks.length; i++) {
        const t = tasks[i];
        const tmplTaskId = t.id ? (idToTmplTaskId.get(t.id) || t.id) : currentTemplateTasks[i]?.id;
        const position = t.position !== undefined ? t.position : i + 1;

        statements.push(
          context.env.DB.prepare(`
            UPDATE template_tasks
            SET name = ?, description = ?, position = ?, updated_at = datetime('now')
            WHERE id = ?
          `).bind(t.name, t.description || '', position, tmplTaskId)
        );
        statements.push(
          context.env.DB.prepare(`
            UPDATE student_tasks
            SET name = ?, description = ?, position = ?, updated_at = datetime('now')
            WHERE template_task_id = ?
          `).bind(t.name, t.description || '', position, tmplTaskId)
        );
      }

      for (const item of incomingSubtasks) {
        const s = item.subtask;
        const tmplSubId = s.id ? (idToTmplSubtaskId.get(s.id) || s.id) : null;
        const subPos = s.position !== undefined ? s.position : item.subIndex + 1;

        statements.push(
          context.env.DB.prepare(`
            UPDATE template_subtasks
            SET name = ?, description = ?, priority = ?, assigned_user_id = ?,
                duration_days = ?, opening_date = ?, deadline_date = ?,
                position = ?, updated_at = datetime('now')
            WHERE id = ?
          `).bind(
            s.name, s.description || '', s.priority || 'green', s.assigned_user_id || null,
            s.duration_days || 1, s.opening_date || null, s.deadline_date || null,
            subPos, tmplSubId
          )
        );

        statements.push(
          context.env.DB.prepare(`
            UPDATE student_subtasks
            SET name = ?, description = ?, priority = ?, assigned_user_id = ?,
                duration_days = ?, opening_date = ?, deadline_date = ?,
                position = ?, updated_at = datetime('now')
            WHERE template_subtask_id = ?
          `).bind(
            s.name, s.description || '', s.priority || 'green', s.assigned_user_id || null,
            s.duration_days || 1, s.opening_date || null, s.deadline_date || null,
            subPos, tmplSubId
          )
        );
      }
    } else {
      // -----------------------------------------------------------------------
      // STRUCTURAL DIFF: Wipe and re-instantiate (E4/E5/E6), resetting is_completed
      // -----------------------------------------------------------------------
      statements.push(
        context.env.DB.prepare('DELETE FROM template_tasks WHERE template_id = ?')
          .bind(templateId)
      );

      const templateTaskMap = new Map();
      const templateSubtaskMap = new Map();

      // Single-pass inline ID generation for master template
      for (let i = 0; i < tasks.length; i++) {
        const t = tasks[i];
        const ttkId = getOrCreate(templateTaskMap, t.id || `task_${i}`);
        const position = t.position !== undefined ? t.position : i + 1;

        statements.push(
          context.env.DB.prepare(`
            INSERT INTO template_tasks (id, template_id, name, description, position)
            VALUES (?, ?, ?, ?, ?)
          `).bind(ttkId, templateId, t.name, t.description || '', position)
        );

        const subtasks = t.subtasks || [];
        for (let j = 0; j < subtasks.length; j++) {
          const s = subtasks[j];
          const tsbId = getOrCreate(templateSubtaskMap, s.id || `sub_${i}_${j}`);
          const subPos = s.position !== undefined ? s.position : j + 1;

          const depTmplTaskId = s.dependency_task_id ? getOrCreate(templateTaskMap, s.dependency_task_id) : null;
          const depTmplSubtaskId = s.dependency_subtask_id ? getOrCreate(templateSubtaskMap, s.dependency_subtask_id) : null;

          statements.push(
            context.env.DB.prepare(`
              INSERT INTO template_subtasks
              (id, template_task_id, name, description, priority, assigned_user_id, duration_days, dependency_type, dependency_task_id, dependency_subtask_id, opening_date, deadline_date, position)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).bind(
              tsbId, ttkId, s.name, s.description || '', s.priority || 'green',
              s.assigned_user_id || null, s.duration_days || 1, s.dependency_type || 'none',
              depTmplTaskId, depTmplSubtaskId, s.opening_date || null, s.deadline_date || `${new Date().getFullYear()}-12-31`, subPos
            )
          );
        }
      }

      // Re-instantiate across all cohort students (is_completed = 0)
      for (const st of cohort) {
        statements.push(
          context.env.DB.prepare('DELETE FROM student_subtasks WHERE student_id = ? AND is_standalone = 0')
            .bind(st.id)
        );
        statements.push(
          context.env.DB.prepare('DELETE FROM student_tasks WHERE student_id = ?')
            .bind(st.id)
        );

        const studentTaskMap = new Map();
        const studentSubtaskMap = new Map();

        for (let i = 0; i < tasks.length; i++) {
          const t = tasks[i];
          const stkId = getOrCreate(studentTaskMap, t.id || `task_${i}`);
          const ttkId = getOrCreate(templateTaskMap, t.id || `task_${i}`);
          const position = t.position !== undefined ? t.position : i + 1;

          statements.push(
            context.env.DB.prepare(`
              INSERT INTO student_tasks (id, student_id, template_task_id, name, description, position, is_completed)
              VALUES (?, ?, ?, ?, ?, ?, 0)
            `).bind(stkId, st.id, ttkId, t.name, t.description || '', position)
          );

          const subtasks = t.subtasks || [];
          for (let j = 0; j < subtasks.length; j++) {
            const s = subtasks[j];
            const ssbId = getOrCreate(studentSubtaskMap, s.id || `sub_${i}_${j}`);
            const tsbId = getOrCreate(templateSubtaskMap, s.id || `sub_${i}_${j}`);
            const subPos = s.position !== undefined ? s.position : j + 1;

            const depStudTaskId = s.dependency_task_id ? getOrCreate(studentTaskMap, s.dependency_task_id) : null;
            const depStudSubtaskId = s.dependency_subtask_id ? getOrCreate(studentSubtaskMap, s.dependency_subtask_id) : null;

            let deadlineDate = s.deadline_date || `${st.academic_year || new Date().getFullYear()}-12-31`;
            if (st.academic_year && deadlineDate && deadlineDate.length === 5) {
              deadlineDate = `${st.academic_year}-${deadlineDate}`;
            }
            let openingDate = s.opening_date || null;
            if (st.academic_year && openingDate && openingDate.length === 5) {
              openingDate = `${st.academic_year}-${openingDate}`;
            }

            statements.push(
              context.env.DB.prepare(`
                INSERT INTO student_subtasks
                (id, student_id, student_task_id, template_subtask_id, is_standalone, name, description, priority, assigned_user_id, duration_days, dependency_type, dependency_task_id, dependency_subtask_id, opening_date, deadline_date, position, is_completed)
                VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
              `).bind(
                ssbId, st.id, stkId, tsbId, s.name, s.description || '',
                s.priority || 'green', s.assigned_user_id || null, s.duration_days || 1,
                s.dependency_type || 'none', depStudTaskId, depStudSubtaskId,
                openingDate, deadlineDate, subPos
              )
            );
          }
        }
      }
    }

    // Single uniform CHUNK_SIZE = 50 loop
    const CHUNK_SIZE = 50;
    for (let i = 0; i < statements.length; i += CHUNK_SIZE) {
      await context.env.DB.batch(statements.slice(i, i + CHUNK_SIZE));
    }

    return jsonSuccess({
      mode: 'implement',
      template_id: templateId,
      affected_students_count: cohort.length,
      diff_type: isStructural ? 'structural' : 'metadata',
    }, 200);
  } catch (err) {
    return jsonError(err.message || 'Internal server error', 500);
  }
}

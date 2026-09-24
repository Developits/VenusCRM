/**
 * functions/api/templates/[id].js
 * GET /api/templates/:id
 *
 * Retrieves the complete hierarchical stage-and-subtask definition of a template.
 */

import { getAuthUser } from '../../_shared/auth.js';
import { jsonSuccess, jsonError } from '../../_shared/db.js';

export async function onRequestGet(context) {
  try {
    const user = await getAuthUser(context);
    if (!user) {
      return jsonError('Authentication required', 401);
    }

    const templateId = context.params.id;
    const template = await context.env.DB.prepare('SELECT * FROM templates WHERE id = ?')
      .bind(templateId)
      .first();

    if (!template) {
      return jsonError('Template not found', 404);
    }

    // Fetch template tasks (stages)
    const tasksRes = await context.env.DB.prepare(
      'SELECT * FROM template_tasks WHERE template_id = ? ORDER BY position ASC'
    ).bind(templateId).all();

    // Fetch template subtasks with assigned user names
    const subtasksRes = await context.env.DB.prepare(`
      SELECT s.*, u.name AS assigned_user_name
      FROM template_subtasks s
      LEFT JOIN users u ON s.assigned_user_id = u.id
      WHERE s.template_task_id IN (SELECT id FROM template_tasks WHERE template_id = ?)
      ORDER BY s.position ASC
    `).bind(templateId).all();

    const allSubtasks = subtasksRes.results || [];

    // Nest subtasks under their parent tasks
    const tasks = (tasksRes.results || []).map((task) => ({
      ...task,
      subtasks: allSubtasks.filter((sub) => sub.template_task_id === task.id),
    }));

    return jsonSuccess({
      template: {
        ...template,
        tasks,
      },
    }, 200);
  } catch (err) {
    return jsonError(err.message || 'Internal server error', 500);
  }
}

/**
 * DELETE /api/templates/:id
 * Soft-deletes a master template (Admin only).
 * R15: Checks student usage; rejects with 409 if in use, sets archived_at otherwise.
 */
export async function onRequestDelete(context) {
  try {
    const authUser = await getAuthUser(context);
    if (!authUser) {
      return jsonError('Authentication required', 401);
    }
    if (authUser.role !== 'admin') {
      return jsonError('Admin access required', 403);
    }

    const templateId = context.params.id;
    const template = await context.env.DB.prepare('SELECT id, archived_at FROM templates WHERE id = ?')
      .bind(templateId)
      .first();

    if (!template || template.archived_at) {
      return jsonError('Template not found', 404);
    }

    const usageRes = await context.env.DB.prepare(
      'SELECT COUNT(*) AS count FROM students WHERE template_id = ?'
    ).bind(templateId).first();

    const count = usageRes ? usageRes.count : 0;
    if (count > 0) {
      return jsonError(`Cannot delete: ${count} students use this template.`, 409);
    }

    await context.env.DB.prepare("UPDATE templates SET archived_at = datetime('now') WHERE id = ?")
      .bind(templateId)
      .run();

    return jsonSuccess({ message: 'Template archived successfully' }, 200);
  } catch (err) {
    return jsonError(err.message || 'Internal server error', 500);
  }
}

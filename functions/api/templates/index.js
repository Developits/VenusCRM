/**
 * functions/api/templates/index.js
 * GET /api/templates
 *
 * Lists all master workflow templates with aggregated task counts, student counts, and creator metadata.
 */

import { getAuthUser } from '../../_shared/auth.js';
import { jsonSuccess, jsonError } from '../../_shared/db.js';

export async function onRequestGet(context) {
  try {
    const user = await getAuthUser(context);
    if (!user) {
      return jsonError('Authentication required', 401);
    }

    const { results } = await context.env.DB.prepare(`
      SELECT 
        t.id,
        t.name,
        t.description,
        t.version,
        t.created_by,
        u.name AS creator_name,
        t.created_at,
        t.updated_at,
        (SELECT COUNT(*) FROM template_tasks tt WHERE tt.template_id = t.id) AS task_count,
        (SELECT COUNT(*) FROM students s WHERE s.template_id = t.id) AS student_count
      FROM templates t
      LEFT JOIN users u ON t.created_by = u.id
      WHERE t.archived_at IS NULL
      ORDER BY t.name ASC
    `).all();

    return jsonSuccess({ templates: results || [] }, 200);
  } catch (err) {
    return jsonError(err.message || 'Internal server error', 500);
  }
}

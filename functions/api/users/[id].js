/**
 * functions/api/users/[id].js
 *
 * DELETE /api/users/:id — Delete team member account (Admin only)
 * R14: Active subtask check with 409 conflict and optional reassignment.
 */

import { getAuthUser } from '../../_shared/auth.js';
import { jsonSuccess, jsonError } from '../../_shared/db.js';

export async function onRequestDelete(context) {
  try {
    const authUser = await getAuthUser(context);
    if (!authUser) {
      return jsonError('Authentication required', 401);
    }
    if (authUser.role !== 'admin') {
      return jsonError('Admin access required', 403);
    }

    const userId = context.params.id;
    if (userId === authUser.id) {
      return jsonError('Cannot delete your own account', 400);
    }
    const user = await context.env.DB.prepare('SELECT id FROM users WHERE id = ?')
      .bind(userId)
      .first();

    if (!user) {
      return jsonError('User not found', 404);
    }

    const url = new URL(context.request.url);
    const reassignTo = url.searchParams.get('reassign_to_user_id') || url.searchParams.get('reassign_to');

    if (reassignTo) {
      if (reassignTo === userId) {
        return jsonError('Cannot reassign tasks to the user being deleted', 400);
      }
      const targetUser = await context.env.DB.prepare('SELECT id FROM users WHERE id = ?')
        .bind(reassignTo)
        .first();
      if (!targetUser) {
        return jsonError('Reassignment target user not found', 400);
      }

      await context.env.DB.batch([
        context.env.DB.prepare(
          'UPDATE student_subtasks SET assigned_user_id = ? WHERE assigned_user_id = ? AND is_completed = 0'
        ).bind(reassignTo, userId),
        context.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId),
      ]);

      return jsonSuccess({ message: 'User deleted and active subtasks reassigned successfully' }, 200);
    }

    // No reassignment: check for active subtasks
    const activeSubtasks = await context.env.DB.prepare(
      'SELECT COUNT(*) AS count FROM student_subtasks WHERE assigned_user_id = ? AND is_completed = 0'
    ).bind(userId).first();

    const count = activeSubtasks ? activeSubtasks.count : 0;
    if (count > 0) {
      return jsonError(`Cannot delete user: reassign ${count} active subtasks first`, 409);
    }

    await context.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId).run();

    return jsonSuccess({ message: 'User deleted successfully' }, 200);
  } catch (err) {
    return jsonError(err.message || 'Internal server error', 500);
  }
}

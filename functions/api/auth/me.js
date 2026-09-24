/**
 * functions/api/auth/me.js
 * GET /api/auth/me
 *
 * Returns current authenticated user profile.
 */

import { getAuthUser } from '../../_shared/auth.js';
import { jsonSuccess, jsonError } from '../../_shared/db.js';

export async function onRequestGet(context) {
  const authUser = await getAuthUser(context);
  if (!authUser) {
    return jsonError('Unauthorized', 401);
  }

  // Ensure user still exists in database and return latest profile
  const userId = authUser.sub || authUser.id;
  const user = await context.env.DB.prepare(
    'SELECT id, name, email, role FROM users WHERE id = ?'
  ).bind(userId).first();

  if (!user) {
    return jsonError('Unauthorized', 401);
  }

  return jsonSuccess({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
  });
}

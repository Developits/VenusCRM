/**
 * functions/api/users/index.js
 *
 * GET /api/users — List team members (Authenticated)
 * POST /api/users — Create new team member (Admin only)
 */

import { getAuthUser, hashPassword } from '../../_shared/auth.js';
import { jsonSuccess, jsonError, parseJson } from '../../_shared/db.js';
import { generateId } from '../../_shared/id.js';

/**
 * GET /api/users
 * Returns list of team members without password_hash.
 */
export async function onRequestGet(context) {
  const authUser = await getAuthUser(context);
  if (!authUser) {
    return jsonError('Authentication required', 401);
  }

  const { results } = await context.env.DB.prepare(
    'SELECT id, name, email, role, created_at FROM users ORDER BY name ASC'
  ).all();

  return jsonSuccess({
    users: results || [],
  });
}

/**
 * POST /api/users
 * Register a new team member account (Admin only).
 */
export async function onRequestPost(context) {
  const authUser = await getAuthUser(context);
  if (!authUser) {
    return jsonError('Authentication required', 401);
  }

  if (authUser.role !== 'admin') {
    return jsonError('Admin access required', 403);
  }

  const body = await parseJson(context.request);
  if (!body) {
    return jsonError('Invalid JSON payload', 400);
  }

  const { name, email, password, role = 'member' } = body;

  if (!name || !email || !password || typeof name !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
    return jsonError('Name, email, and password required', 400);
  }

  const trimmedName = name.trim();
  const trimmedEmail = email.trim();

  if (!trimmedName || !trimmedEmail || !password.trim()) {
    return jsonError('Name, email, and password required', 400);
  }

  if (role !== 'admin' && role !== 'member') {
    return jsonError('Role must be admin or member', 400);
  }

  // Check case-insensitive duplicate email
  const existing = await context.env.DB.prepare(
    'SELECT id FROM users WHERE email = ? COLLATE NOCASE'
  ).bind(trimmedEmail).first();

  if (existing) {
    return jsonError('User with this email already exists', 400);
  }

  const id = generateId();
  const passwordHash = await hashPassword(password);

  await context.env.DB.prepare(
    'INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)'
  ).bind(id, trimmedName, trimmedEmail, passwordHash, role).run();

  return jsonSuccess(
    {
      user: {
        id,
        name: trimmedName,
        email: trimmedEmail,
        role,
      },
    },
    201
  );
}

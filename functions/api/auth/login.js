/**
 * functions/api/auth/login.js
 * POST /api/auth/login
 *
 * Authenticates user credentials via email and password.
 * Issues 7-day HttpOnly session cookie on success.
 */

import { verifyPassword, signJwt, createAuthCookie } from '../../_shared/auth.js';
import { jsonSuccess, jsonError, parseJson } from '../../_shared/db.js';

export async function onRequestPost(context) {
  const body = await parseJson(context.request);
  if (!body) {
    return jsonError('Invalid JSON payload', 400);
  }

  const { email, password } = body;
  if (!email || !password || typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password.trim()) {
    return jsonError('Email and password required', 400);
  }

  const trimmedEmail = email.trim();

  // 1. Query user by email (case-insensitive COLLATE NOCASE)
  const user = await context.env.DB.prepare(
    'SELECT id, name, email, password_hash, role FROM users WHERE email = ? COLLATE NOCASE'
  ).bind(trimmedEmail).first();

  // 2. Verify password with PBKDF2 constant-time check
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return jsonError('Invalid email or password', 401);
  }

  // 3. Issue signed JWT session token
  const token = await signJwt({
    sub: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  }, context.env?.JWT_SECRET);

  // 4. Create HttpOnly SameSite=Strict Secure cookie
  const cookie = createAuthCookie(token);

  return jsonSuccess(
    {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    },
    200,
    { 'Set-Cookie': cookie }
  );
}

/**
 * functions/api/auth/logout.js
 * POST /api/auth/logout
 *
 * Clears the auth_token session cookie.
 */

import { createClearAuthCookie } from '../../_shared/auth.js';
import { jsonSuccess } from '../../_shared/db.js';

export async function onRequestPost() {
  const cookie = createClearAuthCookie();

  return jsonSuccess(
    {
      message: 'Logged out successfully',
    },
    200,
    { 'Set-Cookie': cookie }
  );
}

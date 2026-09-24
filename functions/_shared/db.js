/**
 * functions/_shared/db.js
 * Venus CRM Shared Database Helpers & Ranking Engine
 * Pure Web Standards (ES Modules, WebCrypto, standard Date integer math).
 * Zero external npm dependencies (Ponytail Senior Dev compliance).
 */

export const MS_PER_DAY = 86400000;
export const PRIORITY_ORDER = { red: 1, yellow: 2, green: 3 };

/**
 * Get today's date formatted as YYYY-MM-DD in the specified timezone.
 * Pure Web Standards using Intl.DateTimeFormat (zero external dependencies).
 *
 * @param {string} [tz='Europe/Rome'] IANA timezone identifier
 * @param {Date} [now=new Date()] Optional Date object for testing/mocking
 * @returns {string} Date string in YYYY-MM-DD format
 */
export function getTodayInTimezone(tz = 'Europe/Rome', now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

/**
 * Normalizes and constructs standard Response Headers with Content-Type: application/json.
 *
 * @param {HeadersInit} [headers={}] Additional response headers (e.g. Set-Cookie, Cache-Control)
 * @returns {Headers}
 */
export function buildHeaders(headers = {}) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Content-Type', 'application/json');
  if (!responseHeaders.has('Cache-Control')) {
    responseHeaders.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  }
  if (!responseHeaders.has('Pragma')) {
    responseHeaders.set('Pragma', 'no-cache');
  }
  if (!responseHeaders.has('Expires')) {
    responseHeaders.set('Expires', '0');
  }
  return responseHeaders;
}

/**
 * Generate a standard successful JSON response envelope:
 * { "success": true, "data": ... }
 *
 * @param {any} data Response payload
 * @param {number} [status=200] HTTP Status Code
 * @param {HeadersInit} [headers={}] Additional response headers (e.g. Set-Cookie)
 * @returns {Response}
 */
export function jsonSuccess(data, status = 200, headers = {}) {
  return new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: buildHeaders(headers),
  });
}

/**
 * Generate a standard error JSON response envelope:
 * { "success": false, "error": "Descriptive message" }
 *
 * @param {string|Error} error Error message string or Error object
 * @param {number} [status=400] HTTP Status Code
 * @param {HeadersInit} [headers={}] Additional response headers
 * @returns {Response}
 */
export function jsonError(error, status = 400, headers = {}) {
  const message = typeof error === 'string' ? error : (error?.message || 'An unexpected error occurred');

  return new Response(JSON.stringify({ success: false, error: message }), {
    status,
    headers: buildHeaders(headers),
  });
}

/**
 * Safely parse JSON from a Request object.
 * Returns empty object if body is blank, parsed JSON object if valid, or null if syntax error.
 *
 * @param {Request} request
 * @returns {Promise<object|null>}
 */
export async function parseJson(request) {
  try {
    const text = await request.text();
    if (!text || !text.trim()) return {};
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Parses 'YYYY-MM-DD' or ISO string to UTC midnight milliseconds timestamp.
 * Avoids timezone offsets and platform drift.
 *
 * @param {string} dateStr
 * @returns {number|null}
 */
export function parseDateUtc(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const ts = Date.parse(dateStr.slice(0, 10) + 'T00:00:00Z');
  return isNaN(ts) ? null : ts;
}

/**
 * Plain JS integer date calculation for due_days, approximate_due_date, and approximate_days_remaining.
 *
 * @param {string} deadlineDate
 * @param {number} [durationDays=1]
 * @param {string} todayDateStr
 */
export function calculateDueMath(deadlineDate, durationDays = 1, todayDateStr) {
  const todayUtc = parseDateUtc(todayDateStr);
  const deadlineUtc = parseDateUtc(deadlineDate);

  if (!deadlineUtc || !todayUtc) {
    return { due_days: 9999, approximate_due_date: null, approximate_days_remaining: 9999 };
  }

  const due_days = Math.round((deadlineUtc - todayUtc) / MS_PER_DAY);
  const dur = durationDays || 1;
  const approximate_days_remaining = due_days - dur;
  const approxUtc = deadlineUtc - (dur * MS_PER_DAY);
  const approximate_due_date = new Date(approxUtc).toISOString().slice(0, 10);

  return {
    due_days,
    approximate_due_date,
    approximate_days_remaining,
  };
}

/**
 * Format deadline status badge string per design system.
 *
 * @param {object} subtask
 * @returns {string}
 */
export function formatDeadlineStatus(subtask) {
  if (subtask.is_completed) {
    return 'Completed';
  }
  if (!subtask.is_open) {
    return 'not open yet';
  }
  const due = subtask.due_days;
  if (due <= 0) {
    return `${Math.abs(due)} days overdue`;
  }
  return `${due} days remaining`;
}

/**
 * Evaluate dynamic is_open state based on dependencies (§6.1, E2, E10).
 *
 * @param {object} subtask
 * @param {Map} tasksMap
 * @param {Map} subtasksMap
 * @param {string} todayDateStr
 * @returns {boolean}
 */
export function evaluateIsOpen(subtask, tasksMap, subtasksMap, todayDateStr) {
  const depType = subtask.dependency_type || 'none';

  if (depType === 'none') {
    return true;
  }

  if (depType === 'date') {
    if (!subtask.opening_date) return true;
    const openingDateStr = subtask.opening_date.slice(0, 10);
    return todayDateStr >= openingDateStr;
  }

  if (depType === 'task') {
    if (!subtask.dependency_task_id) return true; // E2/E10: missing dependency treated as satisfied
    const parentTask = tasksMap.get(subtask.dependency_task_id);
    if (!parentTask) return true; // E2/E10: deleted prerequisite treated as satisfied
    return Boolean(parentTask.is_completed);
  }

  if (depType === 'subtask') {
    if (!subtask.dependency_subtask_id) return true; // E2/E10: missing dependency treated as satisfied
    const prereqSubtask = subtasksMap.get(subtask.dependency_subtask_id);
    if (!prereqSubtask) return true; // E2/E10: deleted prerequisite treated as satisfied
    return Boolean(prereqSubtask.is_completed);
  }

  return true;
}

/**
 * Sort subtasks within a student row into three strict partitions (§6.4):
 * 1. Open & Unfinished (due_days asc -> approx_days asc -> priority -> position)
 * 2. Not Open Yet (due_days asc -> position asc)
 * 3. Completed (position asc)
 *
 * @param {Array<object>} subtasks
 * @returns {Array<object>}
 */
export function sortStudentSubtasks(subtasks) {
  return [...subtasks].sort((a, b) => {
    // Tripartite group index: 0 = Open & Unfinished, 1 = Not Open Yet, 2 = Completed
    const getGroup = (s) => {
      if (s.is_completed) return 2;
      if (!s.is_open) return 1;
      return 0;
    };

    const groupA = getGroup(a);
    const groupB = getGroup(b);
    if (groupA !== groupB) return groupA - groupB;

    // Partition 1: Open & Unfinished
    if (groupA === 0) {
      if (a.due_days !== b.due_days) {
        return a.due_days - b.due_days;
      }
      if (a.approximate_days_remaining !== b.approximate_days_remaining) {
        return a.approximate_days_remaining - b.approximate_days_remaining;
      }
      const pA = PRIORITY_ORDER[a.priority] || 99;
      const pB = PRIORITY_ORDER[b.priority] || 99;
      if (pA !== pB) return pA - pB;
      return (a.position || 0) - (b.position || 0);
    }

    // Partition 2: Not Open Yet
    if (groupA === 1) {
      if (a.due_days !== b.due_days) {
        return a.due_days - b.due_days;
      }
      return (a.position || 0) - (b.position || 0);
    }

    // Partition 3: Completed
    return (a.position || 0) - (b.position || 0);
  });
}

/**
 * Global student ranking hierarchy across agency (§6.3, E7, E8):
 * Tier 1: Active open & unfinished (min due_days -> min approx_days -> student name A-Z)
 * Tier 2: Unopened only (earliest upcoming open date -> student name A-Z)
 * Tier 3: 100% completed or empty (student name A-Z)
 *
 * @param {Array<object>} studentsList
 * @param {string} todayDateStr
 * @returns {Array<object>}
 */
export function rankStudents(studentsList, todayDateStr) {
  const enriched = studentsList.map((st) => {
    const subtasks = st.subtasks || [];
    const openUnfinished = subtasks.filter((s) => s.is_open && !s.is_completed);
    const unopened = subtasks.filter((s) => !s.is_open && !s.is_completed);

    let tier = 3; // Default: Completed or 0 subtasks
    let minDue = Infinity;
    let minApprox = Infinity;
    let earliestOpenDate = '9999-99-99';

    if (openUnfinished.length > 0) {
      tier = 1;
      for (const s of openUnfinished) {
        if (s.due_days < minDue) {
          minDue = s.due_days;
          minApprox = s.approximate_days_remaining;
        } else if (s.due_days === minDue && s.approximate_days_remaining < minApprox) {
          minApprox = s.approximate_days_remaining;
        }
      }
    } else if (unopened.length > 0) {
      tier = 2;
      for (const s of unopened) {
        const oDate = s.opening_date || s.deadline_date || '9999-99-99';
        if (oDate < earliestOpenDate) {
          earliestOpenDate = oDate;
        }
      }
    }

    return {
      ...st,
      subtasks: sortStudentSubtasks(subtasks),
      _tier: tier,
      _minDue: minDue,
      _minApprox: minApprox,
      _earliestOpenDate: earliestOpenDate,
    };
  });

  enriched.sort((a, b) => {
    if (a._tier !== b._tier) {
      return a._tier - b._tier;
    }

    if (a._tier === 1) {
      // Primary: lowest due_days
      if (a._minDue !== b._minDue) {
        return a._minDue - b._minDue;
      }
      // Secondary: lowest approximate_days_remaining
      if (a._minApprox !== b._minApprox) {
        return a._minApprox - b._minApprox;
      }
      // Tertiary (E8): student name alphabetically (A->Z, case-insensitive)
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    }

    if (a._tier === 2) {
      // Earliest upcoming open date
      if (a._earliestOpenDate !== b._earliestOpenDate) {
        return a._earliestOpenDate.localeCompare(b._earliestOpenDate);
      }
      // Tertiary: student name alphabetically
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    }

    // Tier 3: Student name alphabetically
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });

  // Strip temporary sorting keys
  return enriched.map(({ _tier, _minDue, _minApprox, _earliestOpenDate, ...st }) => st);
}

/**
 * Detects direct, transitive, and self circular dependencies among subtasks (Rule E3).
 *
 * @param {Array<object>} subtasks
 * @returns {boolean} true if cycle exists, false otherwise
 */
export function hasCircularDependency(subtasks) {
  if (!Array.isArray(subtasks) || subtasks.length === 0) return false;

  const adj = new Map();
  for (const s of subtasks) {
    if (s.id) adj.set(s.id, []);
  }

  for (const s of subtasks) {
    if (s.dependency_type === 'subtask' && s.dependency_subtask_id) {
      if (s.dependency_subtask_id === s.id) return true; // Direct self-cycle
      if (s.id && adj.has(s.id)) {
        adj.get(s.id).push(s.dependency_subtask_id);
      }
    }
  }

  const visited = new Set();
  const recStack = new Set();

  function isCyclic(node) {
    visited.add(node);
    recStack.add(node);

    const neighbors = adj.get(node) || [];
    for (const neighbor of neighbors) {
      if (!visited.has(neighbor)) {
        if (isCyclic(neighbor)) return true;
      } else if (recStack.has(neighbor)) {
        return true;
      }
    }

    recStack.delete(node);
    return false;
  }

  for (const node of adj.keys()) {
    if (!visited.has(node)) {
      if (isCyclic(node)) return true;
    }
  }

  return false;
}

/**
 * Updates stored computed columns (computed_is_open, computed_due_days)
 * for all subtasks of a specific student in Cloudflare D1.
 *
 * @param {object} db Cloudflare D1 database instance
 * @param {string} studentId Target student ID
 * @param {string} [todayStr] Date string in YYYY-MM-DD
 */
export async function updateComputedColumns(db, studentId, todayStr) {
  if (!db || !studentId) return;
  const effectiveToday = todayStr || getTodayInTimezone('Europe/Rome');

  const tasksRes = await db.prepare(
    'SELECT id, is_completed FROM student_tasks WHERE student_id = ?'
  ).bind(studentId).all();

  const tasksMap = new Map();
  for (const t of tasksRes.results || []) {
    tasksMap.set(t.id, t);
  }

  const subtasksRes = await db.prepare(`
    SELECT id, dependency_type, dependency_task_id, dependency_subtask_id,
           opening_date, deadline_date, duration_days, is_completed
    FROM student_subtasks
    WHERE student_id = ?
  `).bind(studentId).all();

  const subtasks = subtasksRes.results || [];
  if (subtasks.length === 0) return;

  const subtasksMap = new Map();
  for (const s of subtasks) {
    subtasksMap.set(s.id, s);
  }

  const updates = [];
  for (const s of subtasks) {
    const isOpen = evaluateIsOpen(s, tasksMap, subtasksMap, effectiveToday) ? 1 : 0;
    const dueMath = calculateDueMath(s.deadline_date, s.duration_days, effectiveToday);

    updates.push(
      db.prepare(`
        UPDATE student_subtasks
        SET computed_is_open = ?, computed_due_days = ?, updated_at = datetime('now')
        WHERE id = ?
      `).bind(isOpen, dueMath.due_days, s.id)
    );
  }

  // ponytail: uniform 50-statement batches for Cloudflare D1 limits
  const CHUNK_SIZE = 50;
  for (let i = 0; i < updates.length; i += CHUNK_SIZE) {
    await db.batch(updates.slice(i, i + CHUNK_SIZE));
  }
}

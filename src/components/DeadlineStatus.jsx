/**
 * src/components/DeadlineStatus.jsx
 * Renders urgency text + optional pulse dot based on due_days and is_open/is_completed.
 */
export default function DeadlineStatus({ subtask }) {
  const { due_days, is_open, is_completed } = subtask;

  if (is_completed) {
    return <span className="text-xs text-urgency-green font-medium">Completed</span>;
  }
  if (!is_open) {
    return <span className="text-xs text-on-surface-variant italic dark:text-zinc-500">not open yet</span>;
  }

  if (due_days === null || due_days === undefined) {
    return null;
  }

  // Open & unfinished — use due_days
  const days = due_days;

  if (days <= 0) {
    const abs = Math.abs(days);
    return (
      <span className="flex items-center gap-1 text-xs text-urgency-red font-semibold">
        <span className="inline-block w-1.5 h-1.5 rounded-full bg-urgency-red animate-pulse" />
        {abs === 0 ? 'Due today' : `${abs} day${abs !== 1 ? 's' : ''} overdue`}
      </span>
    );
  }
  if (days <= 5) {
    return <span className="text-xs text-urgency-red font-medium">{days} day{days !== 1 ? 's' : ''} remaining</span>;
  }
  if (days <= 14) {
    return <span className="text-xs text-urgency-yellow font-medium">{days} days remaining</span>;
  }
  return <span className="text-xs text-on-surface-variant dark:text-zinc-500">{days} days remaining</span>;
}

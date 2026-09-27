/**
 * src/components/PriorityPill.jsx
 * Color pill for red/yellow/green priority.
 */
const CONFIG = {
  red:    { label: 'High',   cls: 'bg-red-50 dark:bg-red-950/30 text-urgency-red border border-red-200 dark:border-red-900/50' },
  yellow: { label: 'Medium', cls: 'bg-amber-50 dark:bg-amber-950/30 text-urgency-yellow border border-amber-200 dark:border-amber-900/50' },
  green:  { label: 'Low',    cls: 'bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800/50' },
};

export default function PriorityPill({ priority }) {
  const { label, cls } = CONFIG[priority] || CONFIG.green;
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>
      {label}
    </span>
  );
}

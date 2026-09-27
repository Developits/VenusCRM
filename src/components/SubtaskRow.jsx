/**
 * src/components/SubtaskRow.jsx
 * Single subtask row with checkbox, name, priority pill, assignee, deadline status.
 * Used on Dashboard and StudentTimeline (3+ places).
 */
import PriorityPill from './PriorityPill.jsx';
import DeadlineStatus from './DeadlineStatus.jsx';

export default function SubtaskRow({ subtask, onToggle, compact = false }) {
  const isCompleted = Boolean(subtask.is_completed);
  const isOpen = subtask.is_open !== false;
  const isLocked = !isOpen && !isCompleted;

  return (
    <div className={`flex items-start gap-2 py-1.5 ${compact ? '' : 'px-0'} ${isLocked ? 'opacity-75' : ''}`}>
      <button
        disabled={isLocked}
        onClick={() => !isLocked && onToggle && onToggle(subtask.id, isCompleted)}
        className={`mt-0.5 flex-shrink-0 focus:outline-none ${isLocked ? 'cursor-not-allowed' : ''}`}
        aria-label={isLocked ? 'Not open yet — prerequisite not completed' : isCompleted ? 'Mark incomplete' : 'Mark complete'}
        title={isLocked ? 'Not open yet — prerequisite not completed' : undefined}
      >
        <span
          className={`material-symbols-outlined text-[20px] transition-colors
            ${isCompleted ? 'text-urgency-green icon-filled' : isLocked ? 'text-outline/40 dark:text-zinc-600' : 'text-outline hover:text-secondary dark:text-zinc-500'}`}
        >
          {isCompleted ? 'check_circle' : 'radio_button_unchecked'}
        </span>
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`text-sm leading-snug ${isCompleted ? 'line-through text-on-surface-variant dark:text-zinc-500' : 'text-on-surface dark:text-zinc-100'}`}>
            {subtask.name}
          </span>
          <PriorityPill priority={subtask.priority} />
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-0.5">
          {subtask.assignee_name || subtask.assigned_user_name ? (
            <span className="text-xs text-on-surface-variant dark:text-zinc-400 flex items-center gap-0.5">
              <span className="material-symbols-outlined text-[13px]">person</span>
              {subtask.assignee_name || subtask.assigned_user_name}
            </span>
          ) : null}
          <DeadlineStatus subtask={subtask} />
        </div>
      </div>
    </div>
  );
}

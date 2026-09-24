/**
 * src/pages/Templates.jsx
 * GET /api/templates — list templates.
 * Click to expand template structure (tasks + subtasks).
 */
import { useState, useEffect } from 'react';
import { api } from '../api.js';
import PriorityPill from '../components/PriorityPill.jsx';

export default function Templates() {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(null);
  const [detail, setDetail] = useState({});

  useEffect(() => {
    api.get('/api/templates').then(d => {
      if (d) setTemplates(d.templates || []);
    }).finally(() => setLoading(false));
  }, []);

  async function toggleExpand(id) {
    if (expanded === id) { setExpanded(null); return; }
    setExpanded(id);
    if (detail[id]) return;
    try {
      const d = await api.get(`/api/templates/${id}`);
      if (d) setDetail(prev => ({ ...prev, [id]: d.template || d }));
    } catch {}
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <h1 className="text-xl font-semibold text-on-surface dark:text-zinc-100 mb-6">Workflow Templates</h1>

      {loading ? (
        <div className="flex justify-center h-40 items-center text-on-surface-variant dark:text-zinc-500">
          <span className="material-symbols-outlined animate-spin text-[32px]">progress_activity</span>
        </div>
      ) : templates.length === 0 ? (
        <div className="text-center py-20 text-on-surface-variant dark:text-zinc-500">
          <span className="material-symbols-outlined text-[48px]">folder_copy</span>
          <p className="text-sm mt-2">No templates yet.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {templates.map(t => (
            <div key={t.id} className="rounded-xl border border-outline-variant dark:border-zinc-800 bg-surface-container-lowest dark:bg-zinc-900 overflow-hidden">
              {/* Template header */}
              <button
                onClick={() => toggleExpand(t.id)}
                className="w-full flex items-center gap-3 px-4 py-3 hover:bg-surface-container dark:hover:bg-zinc-800 transition-colors text-left"
              >
                <span className="material-symbols-outlined text-[20px] text-secondary">folder_copy</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-on-surface dark:text-zinc-100">{t.name}</p>
                  {t.description && (
                    <p className="text-xs text-on-surface-variant dark:text-zinc-500 truncate">{t.description}</p>
                  )}
                </div>
                <span className="text-xs text-on-surface-variant dark:text-zinc-500">v{t.version || 1}</span>
                <span className={`material-symbols-outlined text-[18px] text-on-surface-variant dark:text-zinc-500 transition-transform ${expanded === t.id ? 'rotate-180' : ''}`}>
                  expand_more
                </span>
              </button>

              {/* Template detail */}
              {expanded === t.id && (
                <div className="border-t border-outline-variant dark:border-zinc-800 px-4 py-3">
                  {!detail[t.id] ? (
                    <p className="text-xs text-on-surface-variant dark:text-zinc-500 py-2">Loading…</p>
                  ) : (
                    <TemplateDetail template={detail[t.id]} />
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TemplateDetail({ template }) {
  const tasks = template.tasks || template.template_tasks || [];
  if (tasks.length === 0) return <p className="text-xs text-on-surface-variant italic">No stages defined.</p>;

  return (
    <div className="space-y-3">
      {tasks.map((task, i) => (
        <div key={task.id || i}>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="w-5 h-5 rounded-full bg-secondary/10 text-secondary text-[11px] font-semibold flex items-center justify-center">{i + 1}</span>
            <span className="text-sm font-medium text-on-surface dark:text-zinc-100">{task.name}</span>
          </div>
          <div className="ml-7 space-y-1">
            {(task.subtasks || task.template_subtasks || []).map((sub, j) => (
              <div key={sub.id || j} className="flex items-center gap-2 py-0.5">
                <span className="material-symbols-outlined text-[14px] text-on-surface-variant dark:text-zinc-500">subdirectory_arrow_right</span>
                <span className="text-xs text-on-surface dark:text-zinc-200 flex-1">{sub.name}</span>
                <PriorityPill priority={sub.priority} />
                {sub.duration_days && (
                  <span className="text-[10px] text-on-surface-variant dark:text-zinc-500">{sub.duration_days}d</span>
                )}
              </div>
            ))}
            {(task.subtasks || task.template_subtasks || []).length === 0 && (
              <p className="text-xs text-on-surface-variant italic">No subtasks</p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

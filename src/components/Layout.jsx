/**
 * src/components/Layout.jsx
 * Shell: top nav on desktop, bottom tab bar on mobile.
 * Reads /api/auth/me for current user.
 */
import { useQuery } from '@tanstack/react-query';
import { Outlet, NavLink, Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';

const NAV_ITEMS = [
  { to: '/',          icon: 'dashboard',     label: 'Dashboard' },
  { to: '/tasklist',  icon: 'task',          label: 'Task List' },
  { to: '/students',  icon: 'school',        label: 'Students'  },
  { to: '/templates', icon: 'folder_copy',   label: 'Templates' },
];

export default function Layout() {
  const navigate = useNavigate();

  const { data: meData } = useQuery({
    queryKey: ['me'],
    queryFn: () => api.get('/api/auth/me'),
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const user = meData?.user ?? null;

  async function handleLogout() {
    await api.post('/api/auth/logout').catch(() => {});
    navigate('/login');
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface dark:bg-zinc-950">
      {/* ── Top Nav (md+) ──────────────────────────────────── */}
      <header className="hidden md:flex items-center gap-4 px-6 py-2.5 bg-surface-container-lowest dark:bg-zinc-900 border-b border-outline-variant dark:border-zinc-800 sticky top-0 z-30">
        <Link to="/" className="flex items-center gap-2 select-none hover:opacity-90 transition-opacity">
          <img src="/logo.svg" alt="Venus CRM" className="h-8 w-auto" />
        </Link>
        <nav className="flex items-center gap-1 ml-4">
          {NAV_ITEMS.map(({ to, icon, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors
                ${isActive
                  ? 'bg-secondary/10 text-secondary dark:bg-secondary/20'
                  : 'text-on-surface-variant hover:bg-surface-container dark:hover:bg-zinc-800 dark:text-zinc-400'}`
              }
            >
              <span className="material-symbols-outlined text-[18px]">{icon}</span>
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {user && (
            <span className="text-sm text-on-surface-variant dark:text-zinc-400">
              {user.name}
              <span className="ml-1.5 text-xs bg-secondary/10 text-secondary px-1.5 py-0.5 rounded-full capitalize">{user.role}</span>
            </span>
          )}
          <button
            onClick={handleLogout}
            className="flex items-center gap-1 text-sm text-on-surface-variant hover:text-urgency-red dark:text-zinc-400 transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">logout</span>
            <span className="hidden lg:inline">Logout</span>
          </button>
        </div>
      </header>

      {/* ── Mobile top bar ─────────────────────────────────── */}
      <header className="flex md:hidden items-center px-4 py-2.5 bg-surface-container-lowest dark:bg-zinc-900 border-b border-outline-variant dark:border-zinc-800 sticky top-0 z-30">
        <Link to="/" className="flex items-center select-none">
          <img src="/logo.svg" alt="Venus CRM" className="h-7 w-auto" />
        </Link>
        {user && (
          <span className="ml-auto text-xs text-on-surface-variant dark:text-zinc-400">{user.name}</span>
        )}
        <button onClick={handleLogout} className="ml-3 text-on-surface-variant dark:text-zinc-400">
          <span className="material-symbols-outlined text-[20px]">logout</span>
        </button>
      </header>

      {/* ── Page content ───────────────────────────────────── */}
      <main className="flex-1 pb-20 md:pb-0">
        <Outlet context={{ user }} />
      </main>

      {/* ── Bottom Tab Bar (mobile) ─────────────────────────── */}
      <nav className="fixed bottom-0 inset-x-0 md:hidden bg-surface-container-lowest dark:bg-zinc-900 border-t border-outline-variant dark:border-zinc-800 flex z-30">
        {NAV_ITEMS.map(({ to, icon, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex-1 flex flex-col items-center py-2 gap-0.5 text-[10px] font-medium transition-colors
              ${isActive ? 'text-secondary' : 'text-on-surface-variant dark:text-zinc-500'}`
            }
          >
            <span className={`material-symbols-outlined text-[22px]`}>{icon}</span>
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

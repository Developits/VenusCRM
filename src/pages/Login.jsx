/**
 * src/pages/Login.jsx
 * POST /api/auth/login → redirect to /
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/api/auth/login', { email, password });
      navigate('/');
    } catch (err) {
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-surface dark:bg-zinc-950 px-4">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <img src="/logo.svg" alt="Venus CRM" className="h-12 w-auto" />
        </div>

        <div className="bg-surface-container-lowest dark:bg-zinc-900 rounded-2xl shadow-sm border border-outline-variant dark:border-zinc-800 p-6">
          <h1 className="text-lg font-semibold text-on-surface dark:text-zinc-100 mb-5">Sign in</h1>

          {error && (
            <div className="mb-4 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 px-3 py-2 text-sm text-urgency-red">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-on-surface-variant dark:text-zinc-300 mb-1" htmlFor="email">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full rounded-lg border border-outline-variant dark:border-zinc-700 bg-surface dark:bg-zinc-800 text-on-surface dark:text-zinc-100
                  px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-secondary/40 focus:border-secondary transition"
                placeholder="you@agency.com"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-on-surface-variant dark:text-zinc-300 mb-1" htmlFor="password">
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full rounded-lg border border-outline-variant dark:border-zinc-700 bg-surface dark:bg-zinc-800 text-on-surface dark:text-zinc-100
                  px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-secondary/40 focus:border-secondary transition"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-secondary text-on-secondary font-medium text-sm py-2 rounded-lg hover:bg-secondary/90 active:bg-secondary/80
                focus:outline-none focus:ring-2 focus:ring-secondary/40 transition disabled:opacity-60"
            >
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

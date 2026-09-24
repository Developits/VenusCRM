/**
 * src/components/SlidePanel.jsx
 * Fixed full-height slide-in panel from the right.
 * w-full on mobile, w-[480px] on desktop.
 */
import { useEffect } from 'react';

export default function SlidePanel({ open, onClose, title, children }) {
  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);

  // Prevent body scroll when open
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  return (
    <>
      {/* Backdrop */}
      {open && (
        <div
          className="fixed inset-0 bg-black/40 z-40 transition-opacity"
          onClick={onClose}
        />
      )}

      {/* Panel */}
      <div
        className={`fixed top-0 right-0 h-full w-full md:w-[480px] bg-surface-container-lowest dark:bg-zinc-900 shadow-2xl z-50
          flex flex-col transition-transform duration-300
          ${open ? 'translate-x-0' : 'translate-x-full'}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-outline-variant dark:border-zinc-800 flex-shrink-0">
          <h2 className="font-semibold text-base text-on-surface dark:text-zinc-100">{title}</h2>
          <button
            onClick={onClose}
            className="text-on-surface-variant hover:text-on-surface dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
          >
            <span className="material-symbols-outlined text-[22px]">close</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {children}
        </div>
      </div>
    </>
  );
}

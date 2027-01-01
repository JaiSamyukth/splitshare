import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { motion } from 'motion/react';
import clsx from 'clsx';
import { closeOnBack } from '../utils/backButton';

type Icon = React.ComponentType<{ className?: string }>;

const avatarSizes = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-16 w-16 text-2xl',
};

export function Avatar({ name, photoURL, size = 'md' }: { name?: string; photoURL?: string | null; size?: keyof typeof avatarSizes }) {
  if (photoURL) {
    return <img src={photoURL} alt="" referrerPolicy="no-referrer" className={clsx('shrink-0 rounded-full object-cover', avatarSizes[size])} />;
  }
  return (
    <span aria-hidden className={clsx('flex shrink-0 items-center justify-center rounded-full bg-[var(--color-brand-subtle)] font-bold text-[var(--color-brand)]', avatarSizes[size])}>
      {name?.[0]?.toUpperCase() || '?'}
    </span>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <h1 className="truncate text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function EmptyState({ icon: IconComponent, title, text, action }: { icon: Icon; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="card px-6 py-10 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-brand-subtle)] text-[var(--color-brand)]">
        <IconComponent className="h-6 w-6" />
      </div>
      <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
      <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">{text}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function UnreadDot({ className }: { className?: string }) {
  return (
    <span className={clsx('inline-block h-2 w-2 shrink-0 rounded-full bg-rose-500 align-middle', className)}>
      <span className="sr-only">Unread messages</span>
    </span>
  );
}

/** A row of mutually exclusive choices: page tabs, filters, split types. */
export function Segmented<T extends string>({ label, options, value, onChange, disabled }: {
  label: string;
  options: { key: T; label: string; unread?: boolean }[];
  value: T;
  onChange: (key: T) => void;
  disabled?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-xl bg-slate-200/60 p-1">
      {options.map(option => (
        <button
          key={option.key}
          type="button"
          aria-pressed={value === option.key}
          onClick={() => onChange(option.key)}
          disabled={disabled}
          className={clsx(
            'min-h-10 flex-1 whitespace-nowrap rounded-lg px-1 text-sm font-medium transition-colors disabled:opacity-60',
            value === option.key ? 'bg-white text-[var(--color-brand)] shadow-sm' : 'text-slate-600 hover:text-slate-900'
          )}
        >
          {option.label}
          {option.unread && <UnreadDot className="ml-1.5" />}
        </button>
      ))}
    </div>
  );
}

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-3">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-[4.5rem] animate-pulse rounded-2xl bg-slate-200/70" />)}
    </div>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])';

/**
 * Bottom sheet on phones, centred dialog on larger screens. `footer` stays visible while the body scrolls.
 * Set `keepOpen` once a form has input, so a stray tap outside or Escape does not throw it away.
 */
export function Modal({ title, onClose, children, footer, keepOpen, size = 'md' }: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  keepOpen?: boolean;
  size?: 'sm' | 'md';
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const latest = useRef({ onClose, keepOpen });
  latest.current = { onClose, keepOpen };

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    if (!panel.current?.contains(opener)) panel.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      // With stacked dialogs, only the top one responds.
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (!panel.current || dialogs[dialogs.length - 1] !== panel.current) return;

      if (e.key === 'Escape' && !latest.current.keepOpen) latest.current.onClose();
      if (e.key !== 'Tab') return;

      const items = panel.current.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === panel.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      opener?.focus?.();
    };
  }, []);

  useEffect(() => closeOnBack(() => latest.current.onClose()), []);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="fixed inset-0 bg-slate-900/50"
        onClick={() => { if (!keepOpen) onClose(); }}
      />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className={clsx(
          'relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl outline-none sm:max-h-[88dvh] sm:rounded-3xl',
          size === 'sm' ? 'sm:max-w-sm' : 'sm:max-w-lg'
        )}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 py-3 pl-5 pr-3 sm:pl-6">
          <h2 id={titleId} className="truncate text-lg font-bold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="icon-btn"><X className="h-5 w-5" /></button>
        </div>
        <div className={clsx('min-h-0 overflow-y-auto p-5 sm:p-6', !footer && 'pb-[calc(env(safe-area-inset-bottom)+1.5rem)]')}>{children}</div>
        {footer && (
          <div className="flex shrink-0 gap-3 border-t border-slate-100 px-5 pt-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:px-6">{footer}</div>
        )}
      </motion.div>
    </div>,
    document.body
  );
}

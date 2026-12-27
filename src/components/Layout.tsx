import { useLayoutEffect, useRef, useState } from 'react';
import { Link, Outlet, NavLink, useLocation } from 'react-router-dom';
import { Home, Clock, MessageCircle, Users, Plus, Settings } from 'lucide-react';
import clsx from 'clsx';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import AddExpenseModal from './AddExpenseModal';
import { useData } from '../context/DataContext';
import { directChat, useChat } from '../context/ChatContext';
import { Avatar, UnreadDot } from './ui';

// The phone tab bar fits four of these around the Add button.
// Settings is also reachable from the avatar in the phone header, so it is the one to drop.
const navLinks = [
  { to: '/dashboard', icon: Home, label: 'Home', onPhone: true },
  { to: '/groups', icon: Users, label: 'Groups', onPhone: true },
  { to: '/people', icon: MessageCircle, label: 'People', onPhone: true },
  { to: '/recent', icon: Clock, label: 'Activity', onPhone: true },
  { to: '/settings', icon: Settings, label: 'Settings', onPhone: false },
];

const phoneLinks = navLinks.filter(link => link.onPhone);

export default function Layout() {
  const { currentUser, userProfile } = useAuth();
  const { groups } = useData();
  const { chatPartners, isUnread } = useChat();
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const { pathname } = useLocation();
  const scroller = useRef<HTMLDivElement>(null);

  // Pages share one scroll container, so a new page would otherwise open part-way down.
  useLayoutEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [pathname]);

  const isActive = (to: string) =>
    pathname === to || pathname.startsWith(`${to}/`) || (to === '/recent' && pathname === '/analytics');

  const hasUnread = (to: string) =>
    to === '/groups' ? groups.some(g => isUnread(g.id))
      : to === '/people' && !!currentUser && chatPartners.some(id => isUnread(directChat(currentUser.uid, id).id));

  const phoneTab = (link: typeof navLinks[number]) => (
    <NavLink
      key={link.to}
      to={link.to}
      className={clsx(
        'flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium',
        isActive(link.to) ? 'text-[var(--color-brand)]' : 'text-slate-500'
      )}
    >
      <span className="relative">
        <link.icon className="h-5 w-5" strokeWidth={isActive(link.to) ? 2.5 : 2} />
        {hasUnread(link.to) && <UnreadDot className="absolute -right-1.5 -top-0.5" />}
      </span>
      {link.label}
    </NavLink>
  );

  return (
    <div className="fixed inset-0 flex flex-col bg-[var(--color-surface)] md:flex-row">
      {/* ─── Desktop Sidebar ─── */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <Link to="/dashboard" className="flex h-20 items-center gap-3 px-6">
          <img src="/screen1.png" alt="" className="h-10 w-10 rounded-xl bg-[var(--color-brand-dark)] object-contain p-1" />
          <span className="font-display text-xl font-bold tracking-tight text-slate-900">SplitShare</span>
        </Link>

        <div className="px-4 pb-4">
          <button type="button" onClick={() => setIsAddModalOpen(true)} className="btn-primary w-full">
            <Plus className="h-4 w-4" />
            Add expense
          </button>
        </div>

        <nav aria-label="Main" className="flex-1 space-y-1 px-4">
          {navLinks.map(link => (
            <NavLink
              key={link.to}
              to={link.to}
              className={clsx(
                'flex min-h-11 items-center gap-3 rounded-xl px-4 text-sm font-medium transition-colors',
                isActive(link.to)
                  ? 'bg-[var(--color-brand-subtle)] text-[var(--color-brand-dark)]'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              )}
            >
              <link.icon className="h-[18px] w-[18px]" />
              {link.label}
              {hasUnread(link.to) && <UnreadDot className="ml-auto" />}
            </NavLink>
          ))}
        </nav>

        <Link to="/settings" className="m-4 flex items-center gap-3 rounded-xl p-2 hover:bg-slate-100">
          <Avatar name={userProfile?.displayName} photoURL={userProfile?.photoURL} />
          <span className="min-w-0 truncate text-sm font-semibold text-slate-900">{userProfile?.displayName}</span>
        </Link>
      </aside>

      {/* ─── Phone Header ─── */}
      <header className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 pb-2 pt-[calc(env(safe-area-inset-top)+0.5rem)] md:hidden">
        <Link to="/dashboard" className="flex min-h-11 items-center gap-2.5">
          <img src="/screen1.png" alt="" className="h-8 w-8 rounded-lg bg-[var(--color-brand-dark)] object-contain p-0.5" />
          <span className="font-display text-lg font-bold text-slate-900">SplitShare</span>
        </Link>
        <Link to="/settings" aria-label="Your account and settings" className="flex h-11 w-11 items-center justify-center">
          <Avatar name={userProfile?.displayName} photoURL={userProfile?.photoURL} size="sm" />
        </Link>
      </header>

      {/* ─── Page ─── */}
      <main ref={scroller} className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-5 sm:p-8">
        <motion.div
          key={pathname}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.15 }}
          className="mx-auto max-w-5xl"
        >
          <Outlet />
        </motion.div>
      </main>

      {/* ─── Phone Tab Bar ─── */}
      <nav aria-label="Main" className="flex shrink-0 items-center border-t border-slate-200 bg-white px-2 pb-[env(safe-area-inset-bottom)] md:hidden">
        {phoneLinks.slice(0, 2).map(phoneTab)}
        <button type="button" onClick={() => setIsAddModalOpen(true)} aria-label="Add expense" className="mx-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--color-brand)] text-white active:scale-95">
          <Plus className="h-6 w-6" />
        </button>
        {phoneLinks.slice(2).map(phoneTab)}
      </nav>

      {isAddModalOpen && <AddExpenseModal onClose={() => setIsAddModalOpen(false)} />}
    </div>
  );
}

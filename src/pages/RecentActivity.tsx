import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { format, isToday, isYesterday } from 'date-fns';
import { Receipt, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import ExpenseDetails from '../components/ExpenseDetails';
import ExpenseRow from '../components/ExpenseRow';
import { EmptyState, ListSkeleton, PageHeader, Segmented } from '../components/ui';
import { Expense } from '../types';
import Analytics from './Analytics';

const PAGE_SIZE = 30;

const dayLabel = (expense: Expense) => {
  // A new expense has no server date for a moment, so treat it as today's.
  const date: Date = expense.date?.toDate?.() ?? new Date();
  if (isToday(date)) return 'Today';
  if (isYesterday(date)) return 'Yesterday';
  return format(date, 'MMM d, yyyy');
};

export default function RecentActivity() {
  const { expenses, users, groups, loading } = useData();
  const { currentUser } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'all' | 'expenses' | 'payments'>('all');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [viewingExpense, setViewingExpense] = useState<Expense | null>(null);

  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    return expenses.filter(exp => {
      if (filter !== 'all' && (exp.type === 'settlement') !== (filter === 'payments')) return false;
      if (!term) return true;
      const groupName = groups.find(g => g.id === exp.groupId)?.name;
      return [exp.description, exp.category, exp.notes, groupName, ...exp.participants.map(uid => users[uid]?.displayName)]
        .some(text => text?.toLowerCase().includes(term));
    });
  }, [expenses, users, groups, filter, search]);

  if (!currentUser) return null;

  // Expenses arrive newest first, so days stay in order.
  const days = new Map<string, Expense[]>();
  matches.slice(0, limit).forEach(exp => {
    const label = dayLabel(exp);
    days.set(label, [...(days.get(label) || []), exp]);
  });

  const tab = pathname === '/analytics' ? 'analytics' : 'recent';

  return (
    <div className="space-y-5">
      <PageHeader title="Activity" />
      <div className="sm:max-w-xs">
        <Segmented
          label="Activity view"
          options={[{ key: 'recent', label: 'Transactions' }, { key: 'analytics', label: 'Spending' }]}
          value={tab}
          onChange={key => navigate(`/${key}`)}
        />
      </div>

      {loading ? (
        <ListSkeleton rows={5} />
      ) : tab === 'analytics' ? (
        <Analytics />
      ) : expenses.length === 0 ? (
        <EmptyState icon={Receipt} title="No activity yet" text="Expenses and payments show up here once you add them." />
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                aria-label="Search activity"
                placeholder="Search by name, person or group"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="field pl-10"
              />
            </div>
            <select
              aria-label="Show"
              value={filter}
              onChange={e => setFilter(e.target.value as typeof filter)}
              className="field sm:w-48"
            >
              <option value="all">All activity</option>
              <option value="expenses">Expenses only</option>
              <option value="payments">Payments only</option>
            </select>
          </div>

          {matches.length === 0 && (
            <EmptyState icon={Search} title="Nothing matches" text="Try a different search or show all activity." />
          )}

          {[...days].map(([label, items]) => (
            <section key={label}>
              <h2 className="mb-2 text-sm font-semibold text-slate-600">{label}</h2>
              <ul className="space-y-2">
                {items.map(exp => (
                  <li key={exp.id}><ExpenseRow expense={exp} onClick={() => setViewingExpense(exp)} /></li>
                ))}
              </ul>
            </section>
          ))}

          {matches.length > limit && (
            <button type="button" className="btn-secondary w-full" onClick={() => setLimit(limit + PAGE_SIZE)}>Show more</button>
          )}
        </>
      )}

      {viewingExpense && <ExpenseDetails expense={viewingExpense} onClose={() => setViewingExpense(null)} />}
    </div>
  );
}

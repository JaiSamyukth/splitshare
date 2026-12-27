import { useState } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { Link } from 'react-router-dom';
import { ChevronRight, Mail, Receipt, Users } from 'lucide-react';
import clsx from 'clsx';
import ExpenseList from '../components/ExpenseList';
import SettleUpModal from '../components/SettleUpModal';
import UnlinkedPayments from '../components/UnlinkedPayments';
import { Avatar, EmptyState, ListSkeleton } from '../components/ui';
import { Balance, useBalances } from '../hooks/useBalances';
import { fromCents } from '../utils/balances';
import { formatMoney } from '../utils/currency';

export default function Dashboard() {
  const { expenses, users, groups, loading } = useData();
  const { currentUser, userProfile } = useAuth();
  const [isSettleModalOpen, setIsSettleModalOpen] = useState(false);
  const [settlePrefill, setSettlePrefill] = useState<Balance | null>(null);

  const balances = useBalances();

  if (!currentUser) return null;

  const activeGroups = groups.filter(g => g.members.includes(currentUser.uid));
  const totalOwedToMe = balances.reduce((total, b) => total + Math.max(b.cents, 0), 0);
  const totalIOwe = balances.reduce((total, b) => total - Math.min(b.cents, 0), 0);
  const totalNetBalance = totalOwedToMe - totalIOwe;
  const groupName = (id: string | null) => (id && groups.find(g => g.id === id)?.name) || 'No group';

  const money = (cents: number) => formatMoney(fromCents(cents), userProfile?.currency);
  const invites = groups.filter(g => g.pendingMembers?.includes(currentUser.uid)).length;

  // What you owe comes first: it is the part you can act on.
  const people = [
    ...balances.filter(b => b.cents < 0).sort((a, b) => a.cents - b.cents),
    ...balances.filter(b => b.cents > 0).sort((a, b) => b.cents - a.cents),
  ];

  const openSettleUp = (prefill: Balance | null) => {
    setSettlePrefill(prefill);
    setIsSettleModalOpen(true);
  };

  if (loading) return <ListSkeleton rows={5} />;

  return (
    <div className="space-y-6">
      <h1 className="sr-only">Home</h1>

      {invites > 0 && (
        <Link to="/groups" className="card flex items-center gap-3 p-4 hover:border-[var(--color-brand)]">
          <Mail className="h-5 w-5 shrink-0 text-[var(--color-brand)]" />
          <span className="flex-1 text-sm font-medium text-slate-900">
            {invites === 1 ? 'You have a group invitation' : `You have ${invites} group invitations`}
          </span>
          <span className="text-sm font-semibold text-[var(--color-brand)]">View</span>
        </Link>
      )}

      {/* Balance */}
      <section className="rounded-3xl bg-[var(--color-brand-dark)] p-5 text-white sm:flex sm:items-center sm:justify-between sm:p-8">
        <div>
          <h2 className="text-sm font-medium text-emerald-100">
            {totalNetBalance > 0 ? 'Overall, you are owed' : totalNetBalance < 0 ? 'Overall, you owe' : 'Overall balance'}
          </h2>
          <p className="mt-1 font-display text-4xl font-bold tracking-tight sm:text-5xl">
            {people.length === 0 ? 'All settled up' : money(totalNetBalance)}
          </p>
          {totalOwedToMe > 0 && totalIOwe > 0 && (
            <p className="mt-2 text-sm text-emerald-100">
              You are owed {money(totalOwedToMe)} and you owe {money(totalIOwe)}
            </p>
          )}
        </div>
        {people.length > 0 && (
          <button
            type="button"
            onClick={() => openSettleUp(null)}
            className="mt-5 min-h-11 w-full rounded-xl bg-white px-6 text-sm font-semibold text-[var(--color-brand-dark)] hover:bg-emerald-50 sm:mt-0 sm:w-auto"
          >
            Settle up
          </button>
        )}
      </section>

      <UnlinkedPayments />

      {activeGroups.length === 0 && expenses.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Create your first group"
          text="A group holds the expenses you share, like a trip or a flat. Add people to it and the app works out who owes what."
          action={<Link to="/groups" className="btn-primary">Go to groups</Link>}
        />
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          {/* People */}
          <section>
            <h2 className="section-title mb-3">Who owes what</h2>
            {people.length === 0 ? (
              <p className="card p-5 text-sm text-slate-600">Nobody owes anything right now.</p>
            ) : (
              <ul className="card divide-y divide-slate-100">
                {people.map(balance => {
                  const { userId, groupId, cents } = balance;
                  return (
                    <li key={`${userId}-${groupId}`} className="flex items-center gap-3 p-4">
                      <Link to={`/people/${userId}`} className="flex min-w-0 flex-1 items-center gap-3">
                        <Avatar name={users[userId]?.displayName} photoURL={users[userId]?.photoURL} />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-slate-900">{users[userId]?.displayName || 'Unknown'}</span>
                          <span className={clsx('block text-sm font-medium', cents > 0 ? 'text-positive' : 'text-negative')}>
                            {cents > 0 ? 'owes you' : 'you owe'} {money(cents)}
                          </span>
                          <span className="block truncate text-sm text-slate-600">{groupName(groupId)}</span>
                        </span>
                      </Link>
                      <button type="button" onClick={() => openSettleUp(balance)} className="btn-secondary px-4">
                        {cents > 0 ? 'Got paid' : 'Pay'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Recent activity */}
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="section-title">Recent activity</h2>
              {expenses.length > 0 && (
                <Link to="/recent" className="flex items-center text-sm font-semibold text-[var(--color-brand)]">
                  See all <ChevronRight className="h-4 w-4" />
                </Link>
              )}
            </div>
            {expenses.length === 0 ? (
              <EmptyState icon={Receipt} title="No expenses yet" text="Use the Add expense button to record the first thing someone paid for." />
            ) : (
              <ExpenseList expenses={expenses.slice(0, 5)} />
            )}
          </section>
        </div>
      )}

      {isSettleModalOpen && (
        <SettleUpModal
          onClose={() => {
            setIsSettleModalOpen(false);
            setSettlePrefill(null);
          }}
          prefillUserId={settlePrefill?.userId}
          prefillAmount={settlePrefill ? fromCents(Math.abs(settlePrefill.cents)) : undefined}
          prefillGroupId={settlePrefill?.groupId}
          prefillReceived={!!settlePrefill && settlePrefill.cents > 0}
        />
      )}
    </div>
  );
}

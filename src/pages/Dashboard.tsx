import { useState } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { Link } from 'react-router-dom';
import { ChevronRight, Mail, Receipt, Users } from 'lucide-react';
import clsx from 'clsx';
import ExpenseModal from '../components/ExpenseModal';
import ExpenseRow from '../components/ExpenseRow';
import SettleUpModal from '../components/SettleUpModal';
import { Avatar, EmptyState, ListSkeleton } from '../components/ui';
import { Expense } from '../types';
import { formatMoney } from '../utils/currency';

export default function Dashboard() {
  const { expenses, users, groups, loading } = useData();
  const { currentUser, userProfile } = useAuth();
  const [isSettleModalOpen, setIsSettleModalOpen] = useState(false);
  const [settlePrefill, setSettlePrefill] = useState<{userId: string, amount: number} | null>(null);
  const [viewingExpense, setViewingExpense] = useState<Expense | null>(null);

  if (!currentUser) return null;

  const activeGroups = groups.filter(g => g.members.includes(currentUser.uid));

  let totalOwedToMe = 0;
  let totalIOwe = 0;

  const balances: Record<string, number> = {};

  expenses.forEach(exp => {
    const mySplit = exp.splits[currentUser.uid];
    if (!mySplit) return;

    const myNet = mySplit.paid - mySplit.owed;
    if (myNet === 0) return;

    const others = Object.entries(exp.splits).filter(([uid]) => uid !== currentUser.uid) as [string, { paid: number; owed: number }][];
    
    if (others.length === 1) {
      const [otherId] = others[0];
      balances[otherId] = (balances[otherId] || 0) + myNet;
    } else {
      const totalPositive = Object.values(exp.splits).reduce((sum: number, s: any) => sum + Math.max(0, s.paid - s.owed), 0) as number;
      
      others.forEach(([otherId, otherSplit]) => {
        const otherNet = otherSplit.paid - otherSplit.owed;
        if (myNet > 0 && otherNet < 0) {
          const proportion = myNet / totalPositive;
          balances[otherId] = (balances[otherId] || 0) + (Math.abs(otherNet) * proportion);
        } else if (myNet < 0 && otherNet > 0) {
          const proportion = otherNet / totalPositive;
          balances[otherId] = (balances[otherId] || 0) - (Math.abs(myNet) * proportion);
        }
      });
    }
  });

  let totalNetBalance = 0;
  Object.values(balances).forEach(bal => {
    totalNetBalance += bal;
    if (bal > 0.01) totalOwedToMe += bal;
    if (bal < -0.01) totalIOwe += Math.abs(bal);
  });

  const youOweList = Object.entries(balances).filter(([_, bal]) => bal < -0.01);
  const youAreOwedList = Object.entries(balances).filter(([_, bal]) => bal > 0.01);

  const money = (amount: number) => formatMoney(amount, userProfile?.currency);
  const invites = groups.filter(g => g.pendingMembers?.includes(currentUser.uid)).length;

  // What you owe comes first: it is the part you can act on.
  const people = [
    ...youOweList.sort((a, b) => a[1] - b[1]),
    ...youAreOwedList.sort((a, b) => b[1] - a[1]),
  ];

  const openSettleUp = (prefill: { userId: string, amount: number } | null) => {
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
            {totalNetBalance > 0.01 ? 'Overall, you are owed' : totalNetBalance < -0.01 ? 'Overall, you owe' : 'Overall balance'}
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
                {people.map(([userId, bal]) => (
                  <li key={userId} className="flex items-center gap-3 p-4">
                    <Avatar name={users[userId]?.displayName} photoURL={users[userId]?.photoURL} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-slate-900">{users[userId]?.displayName || 'Unknown'}</p>
                      <p className={clsx('text-sm font-medium', bal > 0 ? 'text-positive' : 'text-negative')}>
                        {bal > 0 ? 'owes you' : 'you owe'} {money(bal)}
                      </p>
                    </div>
                    {bal < 0 && (
                      <button type="button" onClick={() => openSettleUp({ userId, amount: Math.abs(bal) })} className="btn-secondary px-4">
                        Pay
                      </button>
                    )}
                  </li>
                ))}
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
              <ul className="space-y-2">
                {expenses.slice(0, 5).map(exp => (
                  <li key={exp.id}><ExpenseRow expense={exp} onClick={() => setViewingExpense(exp)} showDate /></li>
                ))}
              </ul>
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
          prefillAmount={settlePrefill?.amount}
        />
      )}
      {viewingExpense && <ExpenseModal expense={viewingExpense} onClose={() => setViewingExpense(null)} />}
    </div>
  );
}

import { ArrowRightLeft, Film, Home, Plane, ShoppingCart, Tag, Utensils, Zap } from 'lucide-react';
import { format } from 'date-fns';
import clsx from 'clsx';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { Expense } from '../types';
import { formatMoney } from '../utils/currency';

const categoryIcons: Record<string, typeof Tag> = {
  'Food & Drink': Utensils,
  'Groceries': ShoppingCart,
  'Travel': Plane,
  'Utilities': Zap,
  'Rent': Home,
  'Entertainment': Film,
};

/** One expense or payment, in terms of what it means for the signed-in user. */
export default function ExpenseRow({ expense, onClick, showDate }: { expense: Expense; onClick: () => void; showDate?: boolean }) {
  const { users, groups } = useData();
  const { currentUser, userProfile } = useAuth();
  if (!currentUser) return null;

  const nameOf = (uid?: string) =>
    uid === currentUser.uid ? 'You' : (uid && users[uid]?.displayName) || 'Someone';

  const isPayment = expense.type === 'settlement';
  const payerId = expense.payerId || expense.creatorId;
  const receiverId = expense.participants.find(uid => uid !== payerId);
  const mySplit = expense.splits[currentUser.uid];
  const net = mySplit ? mySplit.paid - mySplit.owed : 0;
  const money = (amount: number) => formatMoney(amount, userProfile?.currency);

  const Icon = isPayment ? ArrowRightLeft : categoryIcons[expense.category || ''] || Tag;
  const title = isPayment
    ? `${nameOf(payerId)} paid ${receiverId === currentUser.uid ? 'you' : nameOf(receiverId)}`
    : expense.description;
  const details = [
    !isPayment && `${nameOf(payerId)} paid ${money(expense.amount)}`,
    groups.find(g => g.id === expense.groupId)?.name,
    showDate && expense.date?.toDate && format(expense.date.toDate(), 'MMM d'),
  ].filter(Boolean).join(' · ') || expense.paymentMethod;

  return (
    <button type="button" onClick={onClick} className="card flex w-full items-center gap-3 p-3 text-left transition-colors hover:border-[var(--color-brand)] sm:p-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--color-brand-subtle)] text-[var(--color-brand)]">
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-slate-900">{title}</span>
        <span className="block truncate text-sm text-slate-600">{details}</span>
      </span>
      <span className="shrink-0 text-right">
        {isPayment ? (
          <span className="block font-semibold text-slate-900">{money(expense.amount)}</span>
        ) : Math.abs(net) < 0.01 ? (
          <span className="text-sm text-slate-600">Nothing owed</span>
        ) : (
          <>
            <span className="block text-xs text-slate-600">{net > 0 ? 'You lent' : 'You borrowed'}</span>
            <span className={clsx('block font-semibold', net > 0 ? 'text-positive' : 'text-negative')}>{money(net)}</span>
          </>
        )}
      </span>
    </button>
  );
}

import { useState } from 'react';
import { format } from 'date-fns';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useUnlinkedPayments } from '../hooks/useBalances';
import { getCurrencySymbol } from '../utils/currency';

/** Lets the user say which group an older payment was for. */
export default function UnlinkedPayments() {
  const { groups, users, editExpense } = useData();
  const { currentUser, userProfile } = useAuth();
  const unlinked = useUnlinkedPayments();
  const [savingId, setSavingId] = useState<string | null>(null);

  if (!currentUser || unlinked.length === 0) return null;

  const currencySymbol = getCurrencySymbol(userProfile?.currency);

  const link = async (paymentId: string, groupId: string) => {
    setSavingId(paymentId);
    try {
      await editExpense(paymentId, { groupId });
    } catch {
      alert('Could not link this payment. Please try again.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-4">
      <p className="text-sm font-semibold text-amber-900">Which group were these payments for?</p>
      {unlinked.map(({ payment, otherId, groupIds }) => {
        const otherName = users[otherId]?.displayName || 'Unknown';
        const date = payment.date?.toDate ? ` on ${format(payment.date.toDate(), 'MMM d, yyyy')}` : '';
        return (
          <div key={payment.id}>
            <p className="text-sm text-amber-900">
              {payment.payerId === currentUser.uid ? `You paid ${otherName}` : `${otherName} paid you`} {currencySymbol}{payment.amount.toFixed(2)}{date}
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              {groupIds.map(id => (
                <button
                  key={id}
                  type="button"
                  disabled={savingId === payment.id}
                  onClick={() => link(payment.id, id)}
                  className="rounded-lg bg-white border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  {groups.find(g => g.id === id)?.name}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

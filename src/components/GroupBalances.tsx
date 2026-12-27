import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight } from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { directDebts, formatCents, simplifyDebts, Transfer } from '../utils/balances';
import { getCurrencySymbol } from '../utils/currency';
import SettleUpModal from './SettleUpModal';

/** Who should pay whom in one group, with the debts it was worked out from. */
export default function GroupBalances({ groupId }: { groupId: string }) {
  const { groupLedgers, users } = useData();
  const { currentUser, userProfile } = useAuth();
  const [showOriginal, setShowOriginal] = useState(false);
  const [paying, setPaying] = useState<Transfer | null>(null);

  const ledger = groupLedgers[groupId];
  const { direct, plan } = useMemo(() => {
    const direct = directDebts(ledger || []);
    return { direct, plan: simplifyDebts(direct) };
  }, [ledger]);

  if (!currentUser) return null;

  const currencySymbol = getCurrencySymbol(userProfile?.currency);
  const nameOf = (id: string) => (id === currentUser.uid ? 'You' : users[id]?.displayName || 'Unknown');
  const isSimplified = JSON.stringify(direct) !== JSON.stringify(plan);

  const renderTransfer = (t: Transfer, canSettle: boolean) => {
    const isMine = t.from === currentUser.uid || t.to === currentUser.uid;
    return (
      <li key={`${t.from}-${t.to}`} className={clsx('flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm', canSettle && isMine ? 'bg-emerald-50' : 'bg-slate-50')}>
        <span className="font-medium text-slate-700 truncate">{nameOf(t.from)}</span>
        <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" aria-label={t.from === currentUser.uid ? 'pay' : 'pays'} />
        <span className="font-medium text-slate-700 truncate">{nameOf(t.to)}</span>
        <span className="ml-auto font-bold text-slate-900 shrink-0">{currencySymbol}{formatCents(t.cents)}</span>
        {canSettle && isMine && (
          <button
            type="button"
            onClick={() => setPaying(t)}
            className="rounded-lg gradient-brand px-3 py-1.5 text-xs font-bold text-white shrink-0 active-bounce"
          >
            {t.from === currentUser.uid ? 'Pay' : 'Got paid'}
          </button>
        )}
      </li>
    );
  };

  return (
    <div>
      <h4 className="text-sm font-semibold text-slate-900 mb-3">Who pays whom</h4>
      {!ledger ? (
        <p className="text-sm text-slate-500">Balances for the whole group aren't available right now.</p>
      ) : plan.length === 0 ? (
        <p className="text-sm text-slate-500">Everyone is settled up.</p>
      ) : (
        <ul className="space-y-2">{plan.map(t => renderTransfer(t, true))}</ul>
      )}

      {isSimplified && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowOriginal(!showOriginal)}
            aria-expanded={showOriginal}
            className="text-xs font-semibold text-[var(--color-brand)] hover:underline"
          >
            {showOriginal ? 'Hide original debts' : 'Show original debts'}
          </button>
          {showOriginal && (
            <>
              <p className="text-xs text-slate-500 mt-2 mb-2">
                What each pair owes from all expenses and payments, before cutting out middlemen. Everyone's total is the same either way.
              </p>
              <ul className="space-y-2">{direct.map(t => renderTransfer(t, false))}</ul>
            </>
          )}
        </div>
      )}

      {paying && createPortal(
        <SettleUpModal
          onClose={() => setPaying(null)}
          prefillUserId={paying.from === currentUser.uid ? paying.to : paying.from}
          prefillAmount={paying.cents / 100}
          prefillGroupId={groupId}
          prefillReceived={paying.to === currentUser.uid}
        />,
        document.body,
      )}
    </div>
  );
}

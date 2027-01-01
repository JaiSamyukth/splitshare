import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight } from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { directDebts, fromCents, simplifyDebts, Transfer } from '../utils/balances';
import { formatMoney } from '../utils/currency';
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

  const nameOf = (id: string) => (id === currentUser.uid ? 'You' : users[id]?.displayName || 'Unknown');
  const isSimplified = JSON.stringify(direct) !== JSON.stringify(plan);

  const renderTransfer = (t: Transfer, canSettle: boolean) => {
    const isMine = t.from === currentUser.uid || t.to === currentUser.uid;
    return (
      <li key={`${t.from}-${t.to}`} className={clsx('flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm', canSettle && isMine ? 'bg-[var(--color-brand-subtle)]' : 'bg-slate-50')}>
        <span className="font-medium text-slate-700 truncate">{nameOf(t.from)}</span>
        <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" aria-label={t.from === currentUser.uid ? 'pay' : 'pays'} />
        <span className="font-medium text-slate-700 truncate">{nameOf(t.to)}</span>
        <span className="ml-auto font-bold text-slate-900 shrink-0">{formatMoney(fromCents(t.cents), userProfile?.currency)}</span>
        {canSettle && isMine && (
          <button
            type="button"
            onClick={() => setPaying(t)}
            className="btn-primary shrink-0 px-4"
          >
            {t.from === currentUser.uid ? 'Pay' : 'Got paid'}
          </button>
        )}
      </li>
    );
  };

  return (
    <div className="card p-4">
      <h2 className="section-title mb-3">Who pays whom</h2>
      {!ledger ? (
        <p className="text-sm text-slate-600">Balances for the whole group aren't available right now.</p>
      ) : plan.length === 0 ? (
        <p className="text-sm text-slate-600">Everyone is settled up.</p>
      ) : (
        <ul className="space-y-2">{plan.map(t => renderTransfer(t, true))}</ul>
      )}

      {isSimplified && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowOriginal(!showOriginal)}
            aria-expanded={showOriginal}
            className="min-h-11 text-sm font-semibold text-[var(--color-brand)] hover:underline"
          >
            {showOriginal ? 'Hide original debts' : 'Show original debts'}
          </button>
          {showOriginal && (
            <>
              <p className="text-sm text-slate-600 mt-2 mb-2">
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

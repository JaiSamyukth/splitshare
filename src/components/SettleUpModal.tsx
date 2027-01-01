import React, { useState } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { ArrowRight, Loader2, Users } from 'lucide-react';
import clsx from 'clsx';
import { useBalances } from '../hooks/useBalances';
import { buildSplits, fromCents, toCents } from '../utils/balances';
import { formatMoney, getCurrencySymbol } from '../utils/currency';
import { Expense } from '../types';
import { useFeedback } from './Feedback';
import { Avatar, EmptyState, Modal, Segmented } from './ui';

export default function SettleUpModal({ onClose, prefillUserId, prefillAmount, prefillGroupId, prefillReceived, initialExpense, isReadOnly }: { onClose: () => void, prefillUserId?: string, prefillAmount?: number, prefillGroupId?: string | null, prefillReceived?: boolean, initialExpense?: Expense, isReadOnly?: boolean }) {
  const { addExpense, editExpense, deleteExpense, groups, users } = useData();
  const { currentUser, userProfile } = useAuth();
  const { toast, confirm } = useFeedback();
  
  const [amount, setAmount] = useState(initialExpense?.amount?.toString() || (prefillAmount ? prefillAmount.toFixed(2) : ''));
  const [selectedFriend, setSelectedFriend] = useState<string>(
    initialExpense ? initialExpense.participants.find(p => p !== currentUser?.uid) || '' : (prefillUserId || '')
  );
  // Which way the money went: paid by the current user, or received by them.
  const [received, setReceived] = useState(
    initialExpense ? initialExpense.payerId !== currentUser?.uid : !!prefillReceived
  );
  const [pickedGroup, setPickedGroup] = useState<string | null | undefined>(
    initialExpense ? initialExpense.groupId || null : prefillGroupId
  );
  const balances = useBalances();
  const [paymentMethod, setPaymentMethod] = useState<string>(initialExpense?.paymentMethod || 'Cash');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!currentUser) return null;

  const friendsIds = Array.from(new Set(groups.flatMap(g => g.members))).filter(id => id !== currentUser.uid);

  // A payment only lowers a group's balance if it is saved with that group.
  const owedByMe = (groupId: string | null) => {
    const cents = balances.find(b => b.userId === selectedFriend && b.groupId === groupId)?.cents || 0;
    return received ? cents : -cents;
  };
  const sharedGroups = groups.filter(g => g.members.includes(currentUser.uid) && g.members.includes(selectedFriend));
  const groupOptions = groups.filter(g => sharedGroups.includes(g) || g.id === pickedGroup);
  const allowNoGroup = !initialExpense?.groupId &&
    (sharedGroups.length === 0 || pickedGroup === null || owedByMe(null) !== 0);
  const selectedGroup = pickedGroup !== undefined
    ? pickedGroup
    : [...sharedGroups].sort((a, b) => owedByMe(b.id) - owedByMe(a.id))[0]?.id || null;
  const outstanding = owedByMe(selectedGroup);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || !selectedFriend || isSubmitting) return;

    const totalCents = toCents(parseFloat(amount));
    if (!(totalCents > 0)) return;

    setError('');
    setIsSubmitting(true);
    try {
      const [payerId, receiverId] = received
        ? [selectedFriend, currentUser.uid]
        : [currentUser.uid, selectedFriend];

      const expenseData = {
        description: 'Payment',
        amount: fromCents(totalCents),
        payerId,
        ...(selectedGroup && { groupId: selectedGroup }),
        participants: [currentUser.uid, selectedFriend],
        splits: buildSplits(totalCents, { [receiverId]: totalCents }, payerId),
        type: 'settlement' as const,
        paymentMethod
      };

      if (initialExpense) {
        await editExpense(initialExpense.id, expenseData);
      } else {
        await addExpense({
          ...expenseData,
          date: new Date(),
          creatorId: currentUser.uid
        });
      }

      toast(initialExpense ? 'Payment updated' : 'Payment recorded');
      onClose();
    } catch (error) {
      console.error("Error settling up:", error);
      setError('The payment was not saved. Check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const currencySymbol = getCurrencySymbol(userProfile?.currency);
  const selectedUserUpi = selectedFriend && users[selectedFriend]?.upiId;
  const upiLink = !received && selectedUserUpi && amount ? `upi://pay?pa=${selectedUserUpi}&pn=${encodeURIComponent(users[selectedFriend]?.displayName || 'Friend')}&am=${amount}` : null;

  const isLocked = isSubmitting || isReadOnly;
  const title = isReadOnly ? 'Payment details' : initialExpense ? 'Edit payment' : 'Settle up';
  const friendName = selectedFriend ? users[selectedFriend]?.displayName || 'Friend' : 'Choose a person';
  // Keep the current person selectable even if they have left every shared group.
  const options = selectedFriend && !friendsIds.includes(selectedFriend) ? [selectedFriend, ...friendsIds] : friendsIds;

  const handleDelete = async () => {
    if (!initialExpense) return;
    const confirmed = await confirm({
      title: 'Delete this payment?',
      text: `The ${formatMoney(initialExpense.amount, userProfile?.currency)} payment will be removed and balances will change. This can't be undone.`,
      confirmLabel: 'Delete',
    });
    if (!confirmed) return;

    setIsSubmitting(true);
    try {
      await deleteExpense(initialExpense.id);
      toast('Payment deleted');
      onClose();
    } catch {
      setError('The payment was not deleted. Check your connection and try again.');
      setIsSubmitting(false);
    }
  };

  if (options.length === 0) {
    return (
      <Modal title={title} onClose={onClose}>
        <EmptyState icon={Users} title="No one to settle up with yet" text="People appear here once you share a group or an expense." />
      </Modal>
    );
  }

  const me = { name: 'You', initial: userProfile?.displayName, photoURL: userProfile?.photoURL };
  const friend = { name: friendName, initial: users[selectedFriend]?.displayName, photoURL: users[selectedFriend]?.photoURL };

  const footer = isReadOnly ? (
    <button type="button" onClick={onClose} className="btn-secondary flex-1">Close</button>
  ) : (
    <>
      {initialExpense && (
        <button type="button" onClick={handleDelete} disabled={isSubmitting} className="btn-secondary text-negative">Delete</button>
      )}
      <button type="submit" form="settle-form" disabled={isSubmitting} className="btn-primary flex-1">
        {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
        {isSubmitting ? 'Saving...' : initialExpense ? 'Save changes' : 'Record payment'}
      </button>
    </>
  );

  return (
    <Modal title={title} onClose={onClose} footer={footer}>
      <form id="settle-form" onSubmit={handleSubmit} className="space-y-5">
        {/* Who pays whom */}
        <div className="flex items-center justify-center gap-4 rounded-2xl bg-slate-50 p-4">
          {(received ? [friend, me] : [me, friend]).map((person, i) => (
            <React.Fragment key={person.name}>
              {i === 1 && <ArrowRight aria-label="paid" className="h-5 w-5 shrink-0 text-slate-500" />}
              <div className="flex min-w-0 flex-1 flex-col items-center gap-2">
                <Avatar name={person.initial} photoURL={person.photoURL} />
                <span className="max-w-full truncate text-sm font-medium text-slate-900">{person.name}</span>
              </div>
            </React.Fragment>
          ))}
        </div>

        <Segmented
          label="Direction"
          options={[{ key: 'paid', label: 'I paid' }, { key: 'received', label: 'I got paid' }]}
          value={received ? 'received' : 'paid'}
          onChange={key => setReceived(key === 'received')}
          disabled={isLocked}
        />

        <div>
          <label htmlFor="settle-friend" className="field-label">{received ? 'Paid by' : 'Paid to'}</label>
          <select id="settle-friend" required value={selectedFriend} onChange={(e) => { setSelectedFriend(e.target.value); setPickedGroup(undefined); }} disabled={isLocked} className="field">
            <option value="" disabled>Choose a person</option>
            {options.map(id => (
              <option key={id} value={id}>{users[id]?.displayName || 'Unknown'}</option>
            ))}
          </select>
        </div>

        {selectedFriend && (
          <div>
            <label htmlFor="settle-group" className="field-label">Group</label>
            <select id="settle-group" value={selectedGroup || ''} onChange={(e) => setPickedGroup(e.target.value || null)} disabled={isLocked} className="field">
              {groupOptions.map(g => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
              {allowNoGroup && <option value="">No group</option>}
            </select>
            {!initialExpense && (
              <p className="mt-1.5 text-sm text-slate-600">
                {outstanding > 0
                  ? `${received ? 'They owe you' : 'You owe them'} ${formatMoney(fromCents(outstanding), userProfile?.currency)} here.`
                  : `${received ? "They don't" : "You don't"} owe anything here.`}
              </p>
            )}
          </div>
        )}

        <div>
          <label htmlFor="settle-amount" className="field-label">Amount</label>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-semibold text-slate-500">{currencySymbol}</span>
            <input
              id="settle-amount"
              type="number"
              inputMode="decimal"
              required
              min="0.01"
              step="0.01"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              disabled={isLocked}
              className={clsx('field h-16 text-3xl font-bold sm:text-3xl', currencySymbol.length > 1 ? 'pl-15' : 'pl-11')}
            />
          </div>
        </div>

        <div>
          <label htmlFor="settle-method" className="field-label">Payment method</label>
          <select id="settle-method" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} disabled={isLocked} className="field">
            {['Cash', 'Card', 'UPI', 'Other'].map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>

        {selectedFriend && !received && !isReadOnly && (
          upiLink ? (
            <div>
              <a href={upiLink} target="_blank" rel="noreferrer" onClick={() => setPaymentMethod('UPI')} className="btn-secondary w-full">Open UPI app to pay</a>
              <p className="mt-2 text-sm text-slate-600">After you pay, come back and tap {initialExpense ? 'Save changes' : 'Record payment'}.</p>
            </div>
          ) : !selectedUserUpi && (
            <p className="text-sm text-slate-600">{friendName} hasn't added a UPI ID, so pay another way and record it here.</p>
          )
        )}

        {error && <p role="alert" className="text-sm font-medium text-negative">{error}</p>}
      </form>
    </Modal>
  );
}

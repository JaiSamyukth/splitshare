import React, { useState } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { ArrowRight, Loader2, Users } from 'lucide-react';
import clsx from 'clsx';
import { formatMoney, getCurrencySymbol } from '../utils/currency';
import { Expense } from '../types';
import { useFeedback } from './Feedback';
import { Avatar, EmptyState, Modal } from './ui';

export default function SettleUpModal({ onClose, prefillUserId, prefillAmount, initialExpense, isReadOnly }: { onClose: () => void, prefillUserId?: string, prefillAmount?: number, initialExpense?: Expense, isReadOnly?: boolean }) {
  const { addExpense, editExpense, deleteExpense, groups, users } = useData();
  const { currentUser, userProfile } = useAuth();
  const { toast, confirm } = useFeedback();
  
  const [amount, setAmount] = useState(initialExpense?.amount?.toString() || (prefillAmount ? prefillAmount.toFixed(2) : ''));
  const [selectedFriend, setSelectedFriend] = useState<string>(
    initialExpense ? initialExpense.participants.find(p => p !== currentUser?.uid) || '' : (prefillUserId || '')
  );
  const [paymentMethod, setPaymentMethod] = useState<string>(initialExpense?.paymentMethod || 'Cash');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!currentUser) return null;

  const friendsIds = Array.from(new Set(groups.flatMap(g => g.members))).filter(id => id !== currentUser.uid);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || !selectedFriend || isSubmitting) return;

    const totalAmount = parseFloat(amount);
    if (isNaN(totalAmount) || totalAmount <= 0) return;

    setError('');
    setIsSubmitting(true);
    try {
      const splits: Record<string, { paid: number; owed: number }> = {
        [currentUser.uid]: { paid: totalAmount, owed: 0 },
        [selectedFriend]: { paid: 0, owed: totalAmount }
      };

      const expenseData = {
        description: 'Payment',
        amount: totalAmount,
        payerId: currentUser.uid,
        participants: [currentUser.uid, selectedFriend],
        splits,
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
  const upiLink = selectedUserUpi && amount ? `upi://pay?pa=${selectedUserUpi}&pn=${encodeURIComponent(users[selectedFriend]?.displayName || 'Friend')}&am=${amount}` : null;

  const isLocked = isSubmitting || isReadOnly;
  const title = isReadOnly ? 'Payment details' : initialExpense ? 'Edit payment' : 'Settle up';
  const friendName = selectedFriend ? users[selectedFriend]?.displayName || 'Friend' : 'Choose a person';
  // On a payment someone else recorded, the money came to you.
  const paidByMe = !initialExpense || initialExpense.payerId === currentUser.uid;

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
        <EmptyState icon={Users} title="No one to settle up with yet" text="People appear here once they join one of your groups." />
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
          {(paidByMe ? [me, friend] : [friend, me]).map((person, i) => (
            <React.Fragment key={person.name}>
              {i === 1 && <ArrowRight aria-label="paid" className="h-5 w-5 shrink-0 text-slate-500" />}
              <div className="flex min-w-0 flex-1 flex-col items-center gap-2">
                <Avatar name={person.initial} photoURL={person.photoURL} />
                <span className="max-w-full truncate text-sm font-medium text-slate-900">{person.name}</span>
              </div>
            </React.Fragment>
          ))}
        </div>

        <div>
          <label htmlFor="settle-friend" className="field-label">{paidByMe ? 'You paid' : 'Paid by'}</label>
          <select id="settle-friend" required value={selectedFriend} onChange={(e) => setSelectedFriend(e.target.value)} disabled={isLocked} className="field">
            <option value="" disabled>Choose a person</option>
            {options.map(id => (
              <option key={id} value={id}>{users[id]?.displayName || 'Unknown'}</option>
            ))}
          </select>
        </div>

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

        {selectedFriend && !isReadOnly && (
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

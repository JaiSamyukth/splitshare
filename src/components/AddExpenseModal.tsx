import React, { useState } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, Loader2, Users } from 'lucide-react';
import clsx from 'clsx';
import { formatMoney, getCurrencySymbol } from '../utils/currency';
import { useFeedback } from './Feedback';
import { Avatar, EmptyState, Modal, Segmented } from './ui';

import { Expense } from '../types';

export default function AddExpenseModal({ onClose, initialExpense, isReadOnly }: { onClose: () => void, initialExpense?: Expense, isReadOnly?: boolean }) {
  const { addExpense, editExpense, deleteExpense, users, groups } = useData();
  const { currentUser, userProfile } = useAuth();
  const { toast, confirm } = useFeedback();
  const navigate = useNavigate();
  
  if (!currentUser) return null;

  const activeGroups = groups.filter(g => g.members.includes(currentUser.uid));

  const [selectedGroup, setSelectedGroup] = useState<string>(initialExpense?.groupId || activeGroups[0]?.id || '');
  const [category, setCategory] = useState<string>(initialExpense?.category || 'General');
  const [amount, setAmount] = useState(initialExpense?.amount?.toString() || '');
  const [splitType, setSplitType] = useState<'equal' | 'exact' | 'percentage' | 'shares'>('equal');
  const [payerId, setPayerId] = useState<string>(initialExpense?.payerId || currentUser.uid);
  const [description, setDescription] = useState(initialExpense?.description || '');
  const [paymentMethod, setPaymentMethod] = useState<string>(initialExpense?.paymentMethod || 'Cash');
  const [notes, setNotes] = useState(initialExpense?.notes || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>(
    initialExpense?.participants || (groups.find(g => g.id === (initialExpense?.groupId || activeGroups[0]?.id))?.members || [])
  );
  
  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>({});
  const [percentages, setPercentages] = useState<Record<string, string>>({});
  const [shares, setShares] = useState<Record<string, string>>({});

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val === '' || /^\d{0,8}(\.\d{0,2})?$/.test(val)) {
      setAmount(val);
    }
  };

  const money = (value: number) => formatMoney(value, userProfile?.currency);

  const handleDelete = async () => {
    if (!initialExpense) return;
    const confirmed = await confirm({
      title: 'Delete this expense?',
      text: `"${initialExpense.description}" will be removed for everyone in the split, and balances will change. This can't be undone.`,
      confirmLabel: 'Delete',
    });
    if (!confirmed) return;

    setIsSubmitting(true);
    try {
      await deleteExpense(initialExpense.id);
      toast('Expense deleted');
      onClose();
    } catch {
      setError('The expense was not deleted. Check your connection and try again.');
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || !selectedGroup || isSubmitting) return;
    setError('');

    const totalAmount = parseFloat(amount);
    if (isNaN(totalAmount) || totalAmount <= 0) return;

    const group = groups.find(g => g.id === selectedGroup);
    if (!group) return;
    
    // Safety check - need at least one participant
    if (selectedParticipants.length === 0) {
      setError('Choose at least one person to split with.');
      return;
    }
    const participants = selectedParticipants;

    const splits: Record<string, { paid: number; owed: number }> = {};
    
    if (splitType === 'equal') {
      const splitAmount = totalAmount / participants.length;
      participants.forEach(p => {
        splits[p] = {
          paid: p === payerId ? totalAmount : 0,
          owed: splitAmount
        };
      });
    } else if (splitType === 'exact') {
      let totalExact = 0;
      participants.forEach(p => {
        const amt = parseFloat(exactAmounts[p] || '0');
        totalExact += amt;
        splits[p] = {
          paid: p === payerId ? totalAmount : 0,
          owed: amt
        };
      });
      if (Math.abs(totalExact - totalAmount) > 0.01) {
        setError(`The amounts add up to ${money(totalExact)}, but the total is ${money(totalAmount)}.`);
        return;
      }
    } else if (splitType === 'percentage') {
      let totalPercent = 0;
      participants.forEach(p => {
        const pct = parseFloat(percentages[p] || '0');
        totalPercent += pct;
        splits[p] = {
          paid: p === payerId ? totalAmount : 0,
          owed: (totalAmount * pct) / 100
        };
      });
      if (Math.abs(totalPercent - 100) > 0.01) {
        setError(`The percentages add up to ${totalPercent}%. They need to reach 100%.`);
        return;
      }
    } else if (splitType === 'shares') {
      let totalShares = 0;
      participants.forEach(p => {
        totalShares += parseFloat(shares[p] || '1');
      });
      if (totalShares <= 0) {
        setError('At least one person needs a share above 0.');
        return;
      }
      participants.forEach(p => {
        const share = parseFloat(shares[p] || '1');
        splits[p] = {
          paid: p === payerId ? totalAmount : 0,
          owed: (totalAmount * share) / totalShares
        };
      });
    }

    setIsSubmitting(true);
    try {
      const expenseData = {
        description: description || 'Group Expense',
        amount: totalAmount,
        payerId: payerId || currentUser.uid,
        groupId: selectedGroup,
        participants,
        splits,
        category,
        paymentMethod,
        notes
      };

      if (initialExpense) {
        await editExpense(initialExpense.id, expenseData);
      } else {
        await addExpense({
          ...expenseData,
          date: new Date(),
          creatorId: currentUser.uid,
          type: 'expense'
        });
      }

      toast(initialExpense ? 'Expense updated' : 'Expense added');
      onClose();
    } catch (error) {
      console.error("Error adding expense:", error);
      setError('The expense was not saved. Check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const currentGroupMembers = groups.find(g => g.id === selectedGroup)?.members || [];
  const selectedGroupMembers = selectedParticipants;

  const totalAmountForDisplay = parseFloat(amount) || 0;
  const currentSplits: Record<string, number> = {};
  
  if (splitType === 'equal') {
    const splitAmount = totalAmountForDisplay / (selectedGroupMembers.length || 1);
    selectedGroupMembers.forEach(p => currentSplits[p] = splitAmount);
  } else if (splitType === 'exact') {
    selectedGroupMembers.forEach(p => currentSplits[p] = parseFloat(exactAmounts[p] || '0') || 0);
  } else if (splitType === 'percentage') {
    selectedGroupMembers.forEach(p => currentSplits[p] = (totalAmountForDisplay * (parseFloat(percentages[p] || '0') || 0)) / 100);
  } else if (splitType === 'shares') {
    let totalShares = 0;
    selectedGroupMembers.forEach(p => totalShares += parseFloat(shares[p] || '1') || 0);
    selectedGroupMembers.forEach(p => {
      const share = parseFloat(shares[p] || '1') || 0;
      currentSplits[p] = totalShares > 0 ? (totalAmountForDisplay * share) / totalShares : 0;
    });
  }

  const currencySymbol = getCurrencySymbol(userProfile?.currency);

  const splitOptions = [
    { key: 'equal' as const, label: 'Equally' },
    { key: 'exact' as const, label: 'Exact' },
    { key: 'percentage' as const, label: 'Percent' },
    { key: 'shares' as const, label: 'Shares' },
  ];

  const nameOf = (uid: string) => uid === currentUser.uid ? 'You' : users[uid]?.displayName || 'Unknown';
  const isLocked = isSubmitting || isReadOnly;
  const title = isReadOnly ? 'Expense details' : initialExpense ? 'Edit expense' : 'Add expense';

  if (activeGroups.length === 0) {
    return (
      <Modal title={title} onClose={onClose}>
        <EmptyState
          icon={Users}
          title="Start with a group"
          text="Expenses are shared inside a group. Create one, invite people, then add what you spent."
          action={
            <button type="button" className="btn-primary" onClick={() => { onClose(); navigate('/groups'); }}>
              Go to groups
            </button>
          }
        />
      </Modal>
    );
  }

  const footer = isReadOnly ? (
    <button type="button" onClick={onClose} className="btn-secondary flex-1">Close</button>
  ) : (
    <>
      {initialExpense && (
        <button type="button" onClick={handleDelete} disabled={isSubmitting} className="btn-secondary text-negative">Delete</button>
      )}
      <button type="submit" form="expense-form" disabled={isSubmitting || selectedParticipants.length === 0} className="btn-primary flex-1">
        {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
        {isSubmitting ? 'Saving...' : initialExpense ? 'Save changes' : 'Add expense'}
      </button>
    </>
  );

  return (
    <Modal title={title} onClose={onClose} footer={footer} keepOpen={!isReadOnly && (!!amount || !!description)}>
      <form id="expense-form" onSubmit={handleSubmit} className="space-y-5">
        {/* Amount and description */}
        <div>
          <label htmlFor="expense-amount" className="field-label">Amount</label>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-semibold text-slate-500">{currencySymbol}</span>
            <input
              id="expense-amount"
              type="number"
              inputMode="decimal"
              autoFocus={!initialExpense}
              required
              min="0.01"
              step="0.01"
              placeholder="0.00"
              value={amount}
              onChange={handleAmountChange}
              disabled={isLocked}
              className={clsx('field h-16 text-3xl font-bold sm:text-3xl', currencySymbol.length > 1 ? 'pl-15' : 'pl-11')}
            />
          </div>
        </div>
        <div>
          <label htmlFor="expense-description" className="field-label">What was it for?</label>
          <input
            id="expense-description"
            type="text"
            placeholder="Dinner, taxi, groceries"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={isLocked}
            className="field"
          />
        </div>

        {/* Group and payer */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="expense-group" className="field-label">Group</label>
            <select
              id="expense-group"
              value={selectedGroup}
              onChange={(e) => {
                const groupId = e.target.value;
                setSelectedGroup(groupId);
                setPayerId(currentUser.uid);
                const group = groups.find(g => g.id === groupId);
                if (group) setSelectedParticipants(group.members);
              }}
              disabled={isLocked}
              className="field truncate"
              required
            >
              {activeGroups.map(g => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="expense-payer" className="field-label">Paid by</label>
            <select id="expense-payer" value={payerId} onChange={(e) => setPayerId(e.target.value)} disabled={isLocked} className="field truncate">
              {currentGroupMembers.map(m => (
                <option key={m} value={m}>{nameOf(m)}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Split */}
        <fieldset disabled={isLocked} className="min-w-0">
          <legend className="field-label">Split between</legend>
          <Segmented label="How to split" options={splitOptions} value={splitType} onChange={setSplitType} disabled={isLocked} />
          <ul className="mt-2 divide-y divide-slate-100">
            {currentGroupMembers.map(m => {
              const isSelected = selectedParticipants.includes(m);
              return (
                <li key={m} className="flex min-h-14 items-center gap-3">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => setSelectedParticipants(prev => isSelected ? prev.filter(p => p !== m) : [...prev, m])}
                      className="h-5 w-5 shrink-0 accent-[var(--color-brand)]"
                    />
                    <Avatar name={users[m]?.displayName} photoURL={users[m]?.photoURL} size="sm" />
                    <span className={clsx('truncate text-sm font-medium', isSelected ? 'text-slate-900' : 'text-slate-500')}>{nameOf(m)}</span>
                  </label>
                  {isSelected && splitType !== 'exact' && (
                    <span className="shrink-0 text-sm font-semibold text-slate-700">{money(currentSplits[m] || 0)}</span>
                  )}
                  {isSelected && splitType !== 'equal' && (
                    <div className="relative w-24 shrink-0">
                      {splitType === 'exact' && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">{currencySymbol}</span>}
                      <input
                        type="number"
                        inputMode="decimal"
                        aria-label={`${nameOf(m)}: ${splitType === 'exact' ? 'amount' : splitType === 'percentage' ? 'percent' : 'shares'}`}
                        min="0"
                        step={splitType === 'shares' ? '0.5' : '0.01'}
                        max={splitType === 'percentage' ? '100' : undefined}
                        value={splitType === 'exact' ? (exactAmounts[m] || '') : splitType === 'percentage' ? (percentages[m] || '') : (shares[m] ?? '1')}
                        onChange={(e) => {
                          const value = e.target.value;
                          if (splitType === 'exact') setExactAmounts(prev => ({ ...prev, [m]: value }));
                          else if (splitType === 'percentage') setPercentages(prev => ({ ...prev, [m]: value }));
                          else setShares(prev => ({ ...prev, [m]: value }));
                        }}
                        className={clsx('field', splitType === 'exact' ? 'pl-8 pr-2' : splitType === 'percentage' ? 'pl-3 pr-7' : 'px-2 text-center')}
                        placeholder={splitType === 'shares' ? '1' : '0'}
                      />
                      {splitType === 'percentage' && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">%</span>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </fieldset>

        {/* Optional details */}
        <details open={!!initialExpense} className="group rounded-xl border border-slate-200">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 text-sm font-medium text-slate-700 [&::-webkit-details-marker]:hidden">
            Category, payment method and notes
            <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
          </summary>
          <div className="grid grid-cols-1 gap-4 px-4 pb-4 pt-1 sm:grid-cols-2">
            <div>
              <label htmlFor="expense-category" className="field-label">Category</label>
              <select id="expense-category" value={category} onChange={(e) => setCategory(e.target.value)} disabled={isLocked} className="field">
                {['General', 'Food & Drink', 'Groceries', 'Travel', 'Utilities', 'Rent', 'Entertainment'].map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="expense-method" className="field-label">Payment method</label>
              <select id="expense-method" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} disabled={isLocked} className="field">
                {['Cash', 'Card', 'UPI', 'Other'].map(m => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="expense-notes" className="field-label">Notes</label>
              <input id="expense-notes" type="text" value={notes} onChange={(e) => setNotes(e.target.value)} disabled={isLocked} className="field" />
            </div>
          </div>
        </details>

        {error && <p role="alert" className="text-sm font-medium text-negative">{error}</p>}
      </form>
    </Modal>
  );
}

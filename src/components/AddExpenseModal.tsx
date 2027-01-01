import React, { useState } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, Loader2, Users } from 'lucide-react';
import clsx from 'clsx';
import { formatMoney, getCurrencySymbol } from '../utils/currency';
import { knownPeople } from '../utils/people';
import { useFeedback } from './Feedback';
import { Avatar, EmptyState, Modal, Segmented } from './ui';
import { buildSplits, fromCents, isEqualSplit, sharers, splitByWeights, splitPercentages, toCents } from '../utils/balances';
import { Expense } from '../types';

/** Expenses with one person outside any group use this in place of a group ID in the form. */
const personValue = (uid: string) => `person:${uid}`;

export default function AddExpenseModal({ onClose, initialExpense, isReadOnly, defaultGroupId, defaultFriendId }: { onClose: () => void, initialExpense?: Expense, isReadOnly?: boolean, defaultGroupId?: string, defaultFriendId?: string }) {
  const { addExpense, editExpense, deleteExpense, users, groups, expenses, friends } = useData();
  const { chatPartners } = useChat();
  const { currentUser, userProfile } = useAuth();
  const { toast, confirm } = useFeedback();
  const navigate = useNavigate();
  
  if (!currentUser) return null;

  const activeGroups = groups.filter(g => g.members.includes(currentUser.uid));

  const initialFriendId = initialExpense
    ? (!initialExpense.groupId && Object.keys(initialExpense.splits).find(id => id !== currentUser.uid))
    : defaultFriendId;
  const people = Array.from(new Set([
    ...(initialFriendId ? [initialFriendId] : []),
    ...knownPeople(currentUser.uid, groups, expenses, [...chatPartners, ...friends]),
  ]));

  // Everyone who can be part of an expense saved to this group, or with this person.
  const peopleIn = (value: string) => {
    const friendId = people.find(id => personValue(id) === value);
    return friendId ? [currentUser.uid, friendId] : groups.find(g => g.id === value)?.members || [];
  };

  const [selectedGroup, setSelectedGroup] = useState<string>(
    initialFriendId ? personValue(initialFriendId)
      : initialExpense?.groupId || defaultGroupId || activeGroups[0]?.id || (people[0] ? personValue(people[0]) : '')
  );
  const [category, setCategory] = useState<string>(initialExpense?.category || 'General');
  const [amount, setAmount] = useState(initialExpense?.amount?.toString() || '');
  const [splitType, setSplitType] = useState<NonNullable<Expense['splitType']>>(
    initialExpense && !isEqualSplit(initialExpense) ? 'exact' : 'equal'
  );
  const [payerId, setPayerId] = useState<string>(initialExpense?.payerId || currentUser.uid);
  const [description, setDescription] = useState(initialExpense?.description || '');
  const [paymentMethod, setPaymentMethod] = useState<string>(initialExpense?.paymentMethod || 'Cash');
  const [notes, setNotes] = useState(initialExpense?.notes || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>(
    initialExpense ? sharers(initialExpense) : peopleIn(selectedGroup)
  );
  
  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>(() =>
    initialExpense
      ? Object.fromEntries(sharers(initialExpense).map(id => [id, initialExpense.splits[id].owed.toFixed(2)]))
      : {}
  );
  const [percentages, setPercentages] = useState<Record<string, string>>({});
  const [shares, setShares] = useState<Record<string, string>>({});

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val === '' || /^\d{0,8}(\.\d{0,2})?$/.test(val)) {
      setAmount(val);
    }
  };

  const currencySymbol = getCurrencySymbol(userProfile?.currency);

  // People who have left the group stay listed on expenses they were part of.
  const currentGroupMembers = Array.from(new Set([
    ...peopleIn(selectedGroup),
    ...(initialExpense && initialExpense.groupId === selectedGroup ? [...sharers(initialExpense), initialExpense.payerId] : []),
  ]));

  // The preview and the saved expense both use these numbers.
  const totalCents = toCents(parseFloat(amount) || 0);
  const weights: Record<string, number> = Object.fromEntries(selectedParticipants.map(p => [
    p,
    splitType === 'percentage' ? parseFloat(percentages[p]) || 0
      : splitType === 'shares' ? parseFloat(shares[p] || '1') || 0
      : 1,
  ]));
  const owedCents: Record<string, number> = splitType === 'exact'
    ? Object.fromEntries(selectedParticipants.map(p => [p, toCents(parseFloat(exactAmounts[p]) || 0)]))
    : splitType === 'percentage'
      ? splitPercentages(totalCents, weights)
      : splitByWeights(totalCents, weights);
  const assignedCents = Object.values(owedCents).reduce((total, cents) => total + cents, 0);

  const money = (cents: number) => formatMoney(fromCents(cents), userProfile?.currency);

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

    const isGroup = groups.some(g => g.id === selectedGroup);
    if (!isGroup && peopleIn(selectedGroup).length === 0) return;
    
    // Safety check - need at least one participant
    if (selectedParticipants.length === 0) {
      setError('Choose at least one person to split with.');
      return;
    }

    if (splitType === 'exact' && assignedCents !== totalCents) {
      setError(`The amounts add up to ${money(assignedCents)}, but the total is ${money(totalCents)}.`);
      return;
    }
    if (splitType === 'percentage') {
      const totalPercent = selectedParticipants.reduce((total, p) => total + (weights[p] || 0), 0);
      // Allow for thirds, such as 33.33 three times.
      if (Math.abs(totalPercent - 100) > 0.05) {
        setError(`The percentages add up to ${Number(totalPercent.toFixed(2))}%. They need to reach 100%.`);
        return;
      }
    }
    if (splitType === 'shares' && assignedCents !== totalCents) {
      setError('At least one person needs a share above 0.');
      return;
    }

    // Whoever recorded the expense stays on it, even with no share of the cost.
    const creatorId = initialExpense?.creatorId || currentUser.uid;
    const splits = buildSplits(totalCents, { [creatorId]: 0, ...owedCents }, payerId);
    const participants = Object.keys(splits);

    setIsSubmitting(true);
    try {
      const expenseData = {
        description: description || (isGroup ? 'Group Expense' : 'Expense'),
        amount: fromCents(totalCents),
        payerId,
        ...(isGroup && { groupId: selectedGroup }),
        participants,
        splits,
        splitType,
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

  const splitOptions = [
    { key: 'equal' as const, label: 'Equally' },
    { key: 'exact' as const, label: 'Exact' },
    { key: 'percentage' as const, label: 'Percent' },
    { key: 'shares' as const, label: 'Shares' },
  ];

  const nameOf = (uid: string) => uid === currentUser.uid ? 'You' : users[uid]?.displayName || 'Unknown';
  const isLocked = isSubmitting || isReadOnly;
  const title = isReadOnly ? 'Expense details' : initialExpense ? 'Edit expense' : 'Add expense';

  if (activeGroups.length === 0 && people.length === 0) {
    return (
      <Modal title={title} onClose={onClose}>
        <EmptyState
          icon={Users}
          title="Add someone to split with"
          text="Create a group for something you share, or find one person to split with directly."
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <button type="button" className="btn-primary" onClick={() => { onClose(); navigate('/groups'); }}>Go to groups</button>
              <button type="button" className="btn-secondary" onClick={() => { onClose(); navigate('/people'); }}>Find a person</button>
            </div>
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
            <label htmlFor="expense-group" className="field-label">Group or person</label>
            <select
              id="expense-group"
              value={selectedGroup}
              onChange={(e) => {
                const groupId = e.target.value;
                setSelectedGroup(groupId);
                setPayerId(currentUser.uid);
                setSelectedParticipants(peopleIn(groupId));
              }}
              disabled={isLocked || (!!initialExpense && !initialExpense.groupId)}
              className="field truncate"
              required
            >
              {activeGroups.length > 0 && (
                <optgroup label="Groups">
                  {activeGroups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                </optgroup>
              )}
              {people.length > 0 && !initialExpense?.groupId && (
                <optgroup label="Just one person">
                  {people.map(id => <option key={id} value={personValue(id)}>{users[id]?.displayName || 'Unknown'}</option>)}
                </optgroup>
              )}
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
                    <span className="shrink-0 text-sm font-semibold text-slate-700">{money(owedCents[m] || 0)}</span>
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
          {splitType === 'exact' && assignedCents !== totalCents && (
            <p className="text-right text-sm font-medium text-negative">
              {money(totalCents - assignedCents)} {assignedCents < totalCents ? 'left to assign' : 'too much'}
            </p>
          )}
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

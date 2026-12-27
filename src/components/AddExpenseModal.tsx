// ... imports ...
import React, { useState } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import { X, Receipt, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { getCurrencySymbol } from '../utils/currency';
import { knownPeople } from '../utils/people';

import { buildSplits, formatCents, fromCents, isEqualSplit, sharers, splitByWeights, splitPercentages, toCents } from '../utils/balances';
import { Expense } from '../types';

/** Expenses with one person outside any group use this in place of a group ID in the form. */
const personValue = (uid: string) => `person:${uid}`;

export default function AddExpenseModal({ onClose, initialExpense, isReadOnly, defaultGroupId, defaultFriendId }: { onClose: () => void, initialExpense?: Expense, isReadOnly?: boolean, defaultGroupId?: string, defaultFriendId?: string }) {
  const { addExpense, editExpense, deleteExpense, users, groups, expenses } = useData();
  const { chatPartners } = useChat();
  const { currentUser, userProfile } = useAuth();
  
  if (!currentUser) return null;

  const activeGroups = groups.filter(g => g.members.includes(currentUser.uid));

  const initialFriendId = initialExpense
    ? (!initialExpense.groupId && Object.keys(initialExpense.splits).find(id => id !== currentUser.uid))
    : defaultFriendId;
  const people = Array.from(new Set([
    ...(initialFriendId ? [initialFriendId] : []),
    ...knownPeople(currentUser.uid, groups, expenses, chatPartners),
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
  const [splitType, setSplitType] = useState<'equal' | 'exact' | 'percentage' | 'shares'>(
    initialExpense && !isEqualSplit(initialExpense) ? 'exact' : 'equal'
  );
  const [payerId, setPayerId] = useState<string>(initialExpense?.payerId || currentUser.uid);
  const [description, setDescription] = useState(initialExpense?.description || '');
  const [paymentMethod, setPaymentMethod] = useState<string>(initialExpense?.paymentMethod || 'Cash');
  const [notes, setNotes] = useState(initialExpense?.notes || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || !selectedGroup || isSubmitting) return;

    const totalAmount = parseFloat(amount);
    if (isNaN(totalAmount) || totalAmount <= 0) return;

    const isGroup = groups.some(g => g.id === selectedGroup);
    if (!isGroup && peopleIn(selectedGroup).length === 0) return;
    
    // Safety check - need at least one participant
    if (selectedParticipants.length === 0) {
      alert("Please select at least one participant.");
      return;
    }

    if (splitType === 'exact' && assignedCents !== totalCents) {
      alert(`Exact amounts must add up to ${currencySymbol}${formatCents(totalCents)}. Currently: ${currencySymbol}${formatCents(assignedCents)}`);
      return;
    }
    if (splitType === 'percentage') {
      const totalPercent = selectedParticipants.reduce((total, p) => total + (weights[p] || 0), 0);
      // Allow for thirds, such as 33.33 three times.
      if (Math.abs(totalPercent - 100) > 0.05) {
        alert(`Percentages must add up to 100%. Currently: ${Number(totalPercent.toFixed(2))}%`);
        return;
      }
    }
    if (splitType === 'shares' && assignedCents !== totalCents) {
      alert('Total shares must be greater than 0.');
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

      onClose();
    } catch (error) {
      console.error("Error adding expense:", error);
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

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-md" 
          onClick={onClose} 
        />
        <motion.div 
          initial={{ opacity: 0, y: '100%' }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: '100%' }}
          transition={{ type: 'spring', damping: 28, stiffness: 300 }}
          className="relative w-full max-w-lg rounded-t-3xl sm:rounded-3xl glass-strong shadow-2xl overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[85vh] mt-auto sm:mt-0"
        >
          <div className="mx-auto mt-3 h-1.5 w-12 rounded-full bg-slate-200 sm:hidden shrink-0" />
          
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6 sm:py-4 bg-white shrink-0">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-50 to-emerald-100 text-emerald-600">
                <Receipt className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">{isReadOnly ? 'Payment Details' : (initialExpense ? 'Edit Expense' : 'Add an expense')}</h2>
            </div>
            <button onClick={onClose} className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-all active:scale-90" disabled={isSubmitting}>
              <X className="h-5 w-5" />
            </button>
          </div>

          {activeGroups.length === 0 && people.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-slate-600 mb-6">Join a group, or find someone under People, to add an expense.</p>
              <button
                onClick={onClose}
                className="rounded-xl bg-slate-900 px-6 py-2.5 text-sm font-semibold text-white transition-all hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto pb-[calc(env(safe-area-inset-bottom)+1.5rem)] sm:pb-6">
              
              {/* Group */}
              <div>
                <label className="block text-xs sm:text-sm font-medium text-slate-600 mb-1.5">Group or person</label>
                <select
                  value={selectedGroup}
                  onChange={(e) => {
                    const groupId = e.target.value;
                    setSelectedGroup(groupId);
                    setPayerId(currentUser.uid);
                    setSelectedParticipants(peopleIn(groupId));
                  }}
                  disabled={isSubmitting || isReadOnly || (!!initialExpense && !initialExpense.groupId)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 sm:py-3 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none transition-all bg-white disabled:opacity-50"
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

              {/* Category */}
              <div>
                <label className="block text-xs sm:text-sm font-medium text-slate-600 mb-1.5">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  disabled={isSubmitting || isReadOnly}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 sm:py-3 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none transition-all bg-white disabled:opacity-50"
                >
                  <option value="General">General</option>
                  <option value="Food & Drink">Food & Drink</option>
                  <option value="Groceries">Groceries</option>
                  <option value="Travel">Travel</option>
                  <option value="Utilities">Utilities</option>
                  <option value="Rent">Rent</option>
                  <option value="Entertainment">Entertainment</option>
                </select>
              </div>

              {/* Amount – Large prominent input */}
              <div>
                <label className="block text-xs sm:text-sm font-medium text-slate-600 mb-1.5">Amount</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-semibold text-lg">{currencySymbol}</span>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    placeholder="0.00"
                    value={amount}
                    onChange={handleAmountChange}
                    disabled={isSubmitting || isReadOnly}
                    className="w-full rounded-xl border border-slate-200 pl-9 pr-4 py-3 text-lg focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none transition-all font-bold text-slate-900 bg-slate-50/50 disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Who's involved? */}
              <div>
                <label className="block text-xs sm:text-sm font-medium text-slate-600 mb-2">Who's involved?</label>
                <div className="flex flex-wrap gap-2">
                  {currentGroupMembers.map(m => {
                    const isSelected = selectedParticipants.includes(m);
                    return (
                      <label 
                        key={m} 
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs sm:text-sm font-medium cursor-pointer transition-all ${
                          isSelected ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                        } ${isReadOnly || isSubmitting ? 'opacity-70 pointer-events-none' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={isSubmitting || isReadOnly}
                          onChange={() => {
                            if (isSelected) {
                              setSelectedParticipants(prev => prev.filter(p => p !== m));
                            } else {
                              setSelectedParticipants(prev => [...prev, m]);
                            }
                          }}
                          className="w-3 h-3 text-emerald-600 border-slate-300 rounded focus:ring-emerald-500"
                        />
                        {m === currentUser.uid ? 'You' : users[m]?.displayName?.split(' ')[0] || m}
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Split options */}
              <div>
                <label className="block text-xs sm:text-sm font-medium text-slate-600 mb-1.5">Split options</label>
                <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
                  {splitOptions.map(opt => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setSplitType(opt.key)}
                      disabled={isSubmitting || isReadOnly}
                      className={`flex-1 rounded-lg py-2 text-xs sm:text-sm font-medium transition-all ${
                        splitType === opt.key
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-500 hover:text-slate-700'
                      } disabled:opacity-50`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Split details */}
              <div className="space-y-2.5 bg-slate-50/50 p-4 rounded-xl border border-slate-200/60">
                <p className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  {splitType === 'equal' ? 'Split equally' : splitType === 'exact' ? 'Enter exact amounts' : splitType === 'percentage' ? 'Enter percentages' : 'Enter shares (default 1)'}
                </p>
                {selectedParticipants.map(p => (
                  <div key={p} className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="h-6 w-6 rounded-full bg-slate-200 flex items-center justify-center text-[10px] font-bold text-slate-500 overflow-hidden shrink-0">
                        {users[p]?.photoURL ? (
                          <img src={users[p].photoURL} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                        ) : (
                          users[p]?.displayName?.[0]?.toUpperCase() || '?'
                        )}
                      </div>
                      <span className="text-sm font-medium text-slate-700 truncate">{p === currentUser.uid ? 'You' : users[p]?.displayName || p}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-semibold text-emerald-600 w-16 text-right">
                        {currencySymbol}{formatCents(owedCents[p] || 0)}
                      </span>
                      {splitType !== 'equal' && (
                        <div className="relative w-28">
                          {splitType === 'exact' && <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">{currencySymbol}</span>}
                          <input
                            type="number"
                            min="0"
                            step={splitType === 'shares' ? '0.5' : splitType === 'percentage' ? '1' : '0.01'}
                            max={splitType === 'percentage' ? '100' : undefined}
                            value={splitType === 'exact' ? (exactAmounts[p] || '') : splitType === 'percentage' ? (percentages[p] || '') : (shares[p] ?? '1')}
                            disabled={isSubmitting || isReadOnly}
                            onChange={(e) => {
                              if (splitType === 'exact') setExactAmounts(prev => ({ ...prev, [p]: e.target.value }));
                              else if (splitType === 'percentage') setPercentages(prev => ({ ...prev, [p]: e.target.value }));
                              else setShares(prev => ({ ...prev, [p]: e.target.value }));
                            }}
                            className={`w-full rounded-lg border border-slate-200 py-1.5 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/20 outline-none disabled:opacity-50 ${
                              splitType === 'exact' ? 'pl-6 pr-2' : splitType === 'percentage' ? 'pl-2 pr-6' : 'px-2 text-center'
                            }`}
                            placeholder={splitType === 'shares' ? '1' : '0'}
                          />
                          {splitType === 'percentage' && <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">%</span>}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                {splitType === 'exact' && assignedCents !== totalCents && (
                  <p className="text-xs font-semibold text-rose-600 text-right pt-1">
                    {currencySymbol}{formatCents(totalCents - assignedCents)} {assignedCents < totalCents ? 'left to assign' : 'too much'}
                  </p>
                )}
              </div>

              {/* Paid by */}
              <div>
                <label className="block text-xs sm:text-sm font-medium text-slate-600 mb-1.5">Paid by</label>
                <select
                  value={payerId}
                  onChange={(e) => setPayerId(e.target.value)}
                  disabled={isSubmitting || isReadOnly}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 sm:py-3 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none transition-all bg-white disabled:opacity-50"
                >
                  {currentGroupMembers.map(m => (
                    <option key={m} value={m}>{m === currentUser.uid ? 'You' : users[m]?.displayName || m}</option>
                  ))}
                </select>
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs sm:text-sm font-medium text-slate-600 mb-1.5">Description (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Dinner at Mario's"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={isSubmitting || isReadOnly}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 sm:py-3 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none transition-all bg-white placeholder:text-slate-400 disabled:opacity-50"
                />
              </div>

              {/* Payment Method & Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs sm:text-sm font-medium text-slate-600 mb-1.5">Payment Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    disabled={isSubmitting || isReadOnly}
                    className="w-full rounded-xl border border-slate-200 px-4 py-2.5 sm:py-3 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none transition-all bg-white disabled:opacity-50"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Card">Card</option>
                    <option value="UPI">UPI</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs sm:text-sm font-medium text-slate-600 mb-1.5">Notes</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Add details..."
                    disabled={isSubmitting || isReadOnly}
                    className="w-full rounded-xl border border-slate-200 px-4 py-2.5 sm:py-3 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none transition-all bg-white placeholder:text-slate-400 disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Summary */}
              <div className="rounded-xl bg-gradient-to-r from-emerald-50 to-emerald-50/50 p-3 sm:p-4 border border-emerald-100">
                <p className="text-xs sm:text-sm text-emerald-800 text-center">
                  Paid by <span className="font-semibold">{payerId === currentUser.uid ? 'you' : users[payerId]?.displayName || 'someone'}</span> and split <span className="font-semibold">{splitType}</span>.
                </p>
              </div>

              {/* Actions */}
              <div className="flex flex-col sm:flex-row justify-end gap-3 pt-4 border-t border-slate-100 shrink-0">
                {isReadOnly ? (
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full sm:w-auto rounded-xl px-8 py-3 sm:py-2.5 text-sm font-semibold transition-colors bg-slate-100 text-slate-700 hover:bg-slate-200 order-1"
                  >
                    Close
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        if (initialExpense && window.confirm("Are you sure you want to delete this expense?")) {
                          setIsSubmitting(true);
                          await deleteExpense(initialExpense.id);
                          setIsSubmitting(false);
                          onClose();
                        } else if (!initialExpense) {
                          onClose();
                        }
                      }}
                      disabled={isSubmitting}
                      className={`w-full sm:w-auto rounded-xl px-5 py-3 sm:py-2.5 text-sm font-semibold transition-colors order-2 sm:order-1 disabled:opacity-50 ${initialExpense ? 'text-rose-600 hover:bg-rose-50' : 'text-slate-600 hover:bg-slate-100'}`}
                    >
                      {initialExpense ? 'Delete' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting || selectedParticipants.length === 0}
                      className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl gradient-brand px-6 py-3 sm:py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-glow-brand)] hover:shadow-lg transition-all active-bounce order-1 sm:order-2 disabled:opacity-70"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Saving...
                        </>
                      ) : (
                        initialExpense ? 'Save Changes' : 'Save Expense'
                      )}
                    </button>
                  </>
                )}
              </div>
            </form>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

import { useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { Expense } from '../types';
import { directDebts, simplifyDebts } from '../utils/balances';

export interface Balance {
  userId: string;
  /** null for balances that don't belong to a group the user is in. */
  groupId: string | null;
  /** Positive: they owe me. Negative: I owe them. */
  cents: number;
}

/**
 * Everything the current user owes or is owed, one entry per person and group.
 * Debts are simplified inside each group and never across groups.
 */
export function useBalances(): Balance[] {
  const { expenses, groups, groupLedgers } = useData();
  const { currentUser } = useAuth();
  const uid = currentUser?.uid;

  return useMemo(() => {
    if (!uid) return [];
    const memberOf = new Set<string>(groups.filter(g => g.members.includes(uid)).map(g => g.id));
    const mine = new Map<string | null, Expense[]>();
    for (const expense of expenses) {
      const groupId = expense.groupId && memberOf.has(expense.groupId) ? expense.groupId : null;
      mine.set(groupId, [...(mine.get(groupId) || []), expense]);
    }

    return [...new Set([...memberOf, ...mine.keys()])].flatMap(groupId => {
      const ledger = groupId && groupLedgers[groupId];
      // Without the whole group's expenses, simplifying could send money to the
      // wrong person, so fall back to the debts this user is directly part of.
      const debts = ledger ? simplifyDebts(directDebts(ledger)) : directDebts(mine.get(groupId) || []);
      return debts
        .filter(d => d.from === uid || d.to === uid)
        .map(d => d.from === uid
          ? { userId: d.to, groupId, cents: -d.cents }
          : { userId: d.from, groupId, cents: d.cents });
    });
  }, [uid, expenses, groups, groupLedgers]);
}

export interface UnlinkedPayment {
  payment: Expense;
  otherId: string;
  /** Groups both people are in, where the payment could belong. */
  groupIds: string[];
}

/**
 * Older versions saved payments without a group, so they never lowered the
 * group's balance. Which group they were for can't be known, so the user picks.
 */
export function useUnlinkedPayments(): UnlinkedPayment[] {
  const { expenses, groups } = useData();
  const { currentUser } = useAuth();
  const uid = currentUser?.uid;

  return useMemo(() => {
    if (!uid) return [];
    const ungrouped = expenses.filter(e => !e.groupId);
    // A payment between people who also share costs outside a group is fine as it is.
    const shareOutsideGroups = new Set(
      ungrouped.filter(e => e.type !== 'settlement').flatMap(e => Object.keys(e.splits)),
    );
    return ungrouped.filter(e => e.type === 'settlement').flatMap(payment => {
      const otherId = Object.keys(payment.splits).find(id => id !== uid);
      if (!otherId || shareOutsideGroups.has(otherId)) return [];
      const groupIds = groups.filter(g => g.members.includes(uid) && g.members.includes(otherId)).map(g => g.id);
      return groupIds.length ? [{ payment, otherId, groupIds }] : [];
    });
  }, [uid, expenses, groups]);
}

import { Expense, Group } from '../types';

/** Everyone the user already shares a group, an expense or a chat with. */
export function knownPeople(uid: string, groups: Group[], expenses: Expense[], chatPartners: string[] = []): string[] {
  const ids = new Set<string>(chatPartners);
  groups.filter(g => g.members.includes(uid)).forEach(g => g.members.forEach(m => ids.add(m)));
  expenses.forEach(e => e.participants.forEach(p => ids.add(p)));
  ids.delete(uid);
  return [...ids];
}

/** Expenses and payments that involve both people, in any group or none. */
export function sharedExpenses(expenses: Expense[], a: string, b: string): Expense[] {
  return expenses.filter(e => e.participants.includes(a) && e.participants.includes(b));
}

/** What `other` owes `me` across the given expenses. Negative means `me` owes. */
export function balanceWith(expenses: Expense[], me: string, other: string): number {
  return expenses.reduce((sum, { splits }) => {
    if (!splits[me] || !splits[other]) return sum;
    const mine = splits[me].paid - splits[me].owed;
    const theirs = splits[other].paid - splits[other].owed;
    if (mine * theirs >= 0) return sum;
    const credit = Object.values(splits).reduce((t, s) => t + Math.max(0, s.paid - s.owed), 0);
    return sum + Math.sign(mine) * (Math.abs(mine) * Math.abs(theirs)) / credit;
  }, 0);
}

/** One person's net position inside a group. */
export function groupNet(expenses: Expense[], groupId: string, uid: string): number {
  return expenses
    .filter(e => e.groupId === groupId && e.splits[uid])
    .reduce((sum, e) => sum + e.splits[uid].paid - e.splits[uid].owed, 0);
}

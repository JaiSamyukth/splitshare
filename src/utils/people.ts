import { Expense, Group } from '../types';

/** Everyone the user already shares a group, an expense or a chat with. */
export function knownPeople(uid: string, groups: Group[], expenses: Expense[], chatPartners: string[]): string[] {
  const ids = new Set<string>(chatPartners);
  groups.filter(g => g.members.includes(uid)).forEach(g => g.members.forEach(m => ids.add(m)));
  expenses.forEach(e => Object.keys(e.splits).forEach(p => ids.add(p)));
  ids.delete(uid);
  return [...ids];
}

/** People to offer before the user types: whoever they split with most recently, then other group members. */
export function suggestedPeople(uid: string, groups: Group[], expenses: Expense[], chatPartners: string[]): string[] {
  const recent = expenses.flatMap(e => Object.keys(e.splits)).filter(id => id !== uid);
  return [...new Set([...recent, ...knownPeople(uid, groups, expenses, chatPartners)])];
}

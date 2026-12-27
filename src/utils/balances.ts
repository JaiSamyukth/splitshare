import type { Expense } from '../types';

// All money maths happens in whole cents, so amounts always add up exactly.
// Every function here is deterministic: two members looking at the same
// expenses always see the same result.

export type Splits = Expense['splits'];

/** `from` owes (or should pay) `to`. */
export interface Transfer {
  from: string;
  to: string;
  cents: number;
}

type LedgerExpense = Pick<Expense, 'amount' | 'splits' | 'payerId'>;

export const toCents = (amount: number) => Math.round(amount * 100);
export const fromCents = (cents: number) => cents / 100;
export const formatCents = (cents: number) => (Math.abs(cents) / 100).toFixed(2);

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Divide `totalCents` in proportion to `weights`. Leftover cents go to the
 * largest remainders, so the parts always sum to exactly `totalCents`.
 */
export function splitByWeights(totalCents: number, weights: Record<string, number>): Record<string, number> {
  const ids = Object.keys(weights).sort(byId);
  const totalWeight = sum(ids.map(id => weights[id]));
  if (!(totalWeight > 0)) return Object.fromEntries(ids.map(id => [id, 0]));

  const parts = ids.map(id => {
    const exact = (totalCents * weights[id]) / totalWeight;
    // The epsilon keeps float noise from turning 1999.9999999 into 1999.
    const cents = Math.floor(exact + 1e-6);
    return { id, cents, remainder: exact - cents };
  });
  const leftover = totalCents - sum(parts.map(p => p.cents));
  [...parts]
    .sort((a, b) => (Math.abs(b.remainder - a.remainder) > 1e-6 ? b.remainder - a.remainder : byId(a.id, b.id)))
    .slice(0, leftover)
    .forEach(p => { p.cents += 1; });
  return Object.fromEntries(parts.map(p => [p.id, p.cents]));
}

export function splitEqually(totalCents: number, ids: string[]): Record<string, number> {
  return splitByWeights(totalCents, Object.fromEntries(ids.map(id => [id, 1])));
}

/**
 * Percentages that don't add up to 100 yet are shown as typed. Once they do
 * (thirds may come to 99.99), the parts add up to the full total.
 */
export function splitPercentages(totalCents: number, percentages: Record<string, number>): Record<string, number> {
  const complete = Math.abs(sum(Object.values(percentages)) - 100) <= 0.05;
  if (complete) return splitByWeights(totalCents, percentages);
  return Object.fromEntries(Object.entries(percentages).map(([id, p]) => [id, Math.round((totalCents * p) / 100)]));
}

/**
 * The `splits` map to store. The payer is always included, even with no share
 * of the cost, because otherwise nobody would be credited for paying.
 */
export function buildSplits(totalCents: number, owedCents: Record<string, number>, payerId: string): Splits {
  const splits: Splits = {};
  for (const id of new Set([...Object.keys(owedCents), payerId])) {
    splits[id] = {
      paid: id === payerId ? fromCents(totalCents) : 0,
      owed: fromCents(owedCents[id] || 0),
    };
  }
  return splits;
}

/**
 * Repair splits saved by older versions, which could omit the payer and
 * store fractions of a cent.
 */
export function normalizeExpense<T extends LedgerExpense>(expense: T): T {
  const totalCents = toCents(expense.amount);
  const owed = Object.fromEntries(
    Object.entries(expense.splits).map(([id, s]) => [id, s.owed]),
  );
  if (!expense.payerId || !(sum(Object.values(owed)) > 0)) return expense;
  return {
    ...expense,
    splits: buildSplits(totalCents, splitByWeights(totalCents, owed), expense.payerId),
  };
}

/** People who carry part of the cost; the payer may not be one of them. */
export function sharers(expense: Pick<Expense, 'splits'>): string[] {
  return Object.keys(expense.splits).filter(id => expense.splits[id].owed > 0);
}

export function isEqualSplit(expense: Pick<Expense, 'splits'>): boolean {
  const owed = sharers(expense).map(id => toCents(expense.splits[id].owed));
  return Math.max(...owed) - Math.min(...owed) <= 1;
}

/** What each person is up (+) or down (-) overall, in cents. */
export function netBalances(expenses: LedgerExpense[]): Record<string, number> {
  const net: Record<string, number> = {};
  for (const { splits } of expenses) {
    for (const [id, s] of Object.entries(splits)) {
      net[id] = (net[id] || 0) + toCents(s.paid) - toCents(s.owed);
    }
  }
  return net;
}

/** Debts keyed debtor -> creditor, with opposite debts between two people offset. */
class DebtGraph {
  private debts = new Map<string, Map<string, number>>();

  get(from: string, to: string) {
    return this.debts.get(from)?.get(to) || 0;
  }

  add(from: string, to: string, cents: number) {
    if (from === to || cents === 0) return;
    const net = this.get(from, to) - this.get(to, from) + cents;
    this.set(from, to, Math.max(net, 0));
    this.set(to, from, Math.max(-net, 0));
  }

  private set(from: string, to: string, cents: number) {
    if (!this.debts.has(from)) this.debts.set(from, new Map());
    if (cents > 0) this.debts.get(from)!.set(to, cents);
    else this.debts.get(from)!.delete(to);
  }

  creditorsOf(id: string) {
    return [...(this.debts.get(id)?.keys() || [])].sort(byId);
  }

  debtorsOf(id: string) {
    return this.people().filter(other => this.get(other, id) > 0);
  }

  people() {
    return [...this.debts.keys()].sort(byId);
  }

  transfers(): Transfer[] {
    return this.people().flatMap(from =>
      this.creditorsOf(from).map(to => ({ from, to, cents: this.get(from, to) })),
    );
  }
}

/** Who owes whom straight from the expenses, with no simplification. */
export function directDebts(expenses: LedgerExpense[]): Transfer[] {
  const graph = new DebtGraph();
  for (const expense of expenses) {
    const net = Object.entries(netBalances([expense])).sort(([a], [b]) => byId(a, b));
    const creditors = net.filter(([, c]) => c > 0).map(([id, cents]) => ({ id, cents }));
    for (const [debtor, cents] of net) {
      let owed = -cents;
      for (const creditor of creditors) {
        if (owed <= 0) break;
        const part = Math.min(owed, creditor.cents);
        graph.add(debtor, creditor.id, part);
        creditor.cents -= part;
        owed -= part;
      }
    }
  }
  return graph.transfers();
}

/**
 * Cut out middlemen: if A owes B and B owes C, A pays C directly.
 *
 * Guarantees: everyone's net balance is unchanged, nobody both pays and
 * receives, and A is only ever asked to pay C when a chain of real debts
 * already led from A to C.
 */
export function simplifyDebts(debts: Transfer[]): Transfer[] {
  const graph = new DebtGraph();
  debts.forEach(d => graph.add(d.from, d.to, d.cents));

  // Each pass-through lowers the total owed, so this always finishes.
  for (const middle of graph.people()) {
    for (;;) {
      const [debtor] = graph.debtorsOf(middle);
      const [creditor] = graph.creditorsOf(middle);
      if (!debtor || !creditor) break;
      const cents = Math.min(graph.get(debtor, middle), graph.get(middle, creditor));
      graph.add(debtor, middle, -cents);
      graph.add(middle, creditor, -cents);
      graph.add(debtor, creditor, cents);
    }
  }

  // Now people only pay or only receive. If two or more payers share the same
  // receivers in a loop, shift amounts around it until one payment drops out.
  for (let loop = findLoop(graph.transfers()); loop; loop = findLoop(graph.transfers())) {
    const shrinking = loop.filter((_, i) => i % 2 === 1);
    const cents = Math.min(...shrinking.map(t => t.cents));
    loop.forEach((t, i) => graph.add(t.from, t.to, i % 2 === 1 ? -cents : cents));
  }
  return graph.transfers();
}

/** A closed loop of payments, ignoring direction, listed in order round the loop. */
function findLoop(transfers: Transfer[]): Transfer[] | null {
  const paths = new Map<string, Transfer[]>(); // person -> payments linking them to their root
  const accepted: Transfer[] = [];
  const pathBetween = (start: string, end: string): Transfer[] | null => {
    paths.clear();
    paths.set(start, []);
    const queue = [start];
    for (const id of queue) {
      if (id === end) return paths.get(id)!;
      for (const t of accepted) {
        const next = t.from === id ? t.to : t.to === id ? t.from : null;
        if (next && !paths.has(next)) {
          paths.set(next, [...paths.get(id)!, t]);
          queue.push(next);
        }
      }
    }
    return null;
  };
  for (const t of transfers) {
    const path = pathBetween(t.to, t.from);
    if (path) return [t, ...path];
    accepted.push(t);
  }
  return null;
}

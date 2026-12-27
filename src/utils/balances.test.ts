import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildSplits, directDebts, netBalances, normalizeExpense, simplifyDebts, splitByWeights, splitEqually, Transfer,
} from './balances';

const expense = (payerId: string, cents: number, ids: string[]) => ({
  payerId, amount: cents / 100, splits: buildSplits(cents, splitEqually(cents, ids), payerId),
});
const total = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
const netOf = (ts: Transfer[]) => {
  const net: Record<string, number> = {};
  ts.forEach(t => { net[t.from] = (net[t.from] || 0) - t.cents; net[t.to] = (net[t.to] || 0) + t.cents; });
  return net;
};
const nonZero = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== 0).sort());

test('100.00 split three ways adds up to 100.00', () => {
  assert.deepEqual(splitEqually(10000, ['a', 'b', 'c']), { a: 3334, b: 3333, c: 3333 });
});

test('percent and share splits add up exactly', () => {
  assert.equal(total(splitByWeights(999, { a: 33.33, b: 33.33, c: 33.34 })), 999);
  assert.deepEqual(splitByWeights(1000, { a: 2, b: 1, c: 0 }), { a: 667, b: 333, c: 0 });
});

test('a payer who does not share the cost is still owed all of it', () => {
  assert.deepEqual(directDebts([expense('c', 10000, ['a', 'b'])]), [
    { from: 'a', to: 'c', cents: 5000 }, { from: 'b', to: 'c', cents: 5000 },
  ]);
});

test('old expenses saved without the payer are repaired', () => {
  const old = { payerId: 'c', amount: 100, splits: { a: { paid: 0, owed: 50 }, b: { paid: 0, owed: 50 } } };
  assert.deepEqual(netBalances([normalizeExpense(old)]), { a: -5000, b: -5000, c: 10000 });
});

test('old expenses with fractions of a cent are repaired', () => {
  const owed = 100 / 3;
  const old = { payerId: 'a', amount: 100, splits: { a: { paid: 100, owed }, b: { paid: 0, owed }, c: { paid: 0, owed } } };
  assert.equal(total(netBalances([normalizeExpense(old)])), 0);
});

test('A owes B and B owes C becomes A pays C', () => {
  assert.deepEqual(simplifyDebts([{ from: 'a', to: 'b', cents: 1000 }, { from: 'b', to: 'c', cents: 1000 }]),
    [{ from: 'a', to: 'c', cents: 1000 }]);
});

test('unequal chain keeps the part that is still owed to the middle person', () => {
  assert.deepEqual(simplifyDebts([{ from: 'a', to: 'b', cents: 1500 }, { from: 'b', to: 'c', cents: 1000 }]),
    [{ from: 'a', to: 'b', cents: 500 }, { from: 'a', to: 'c', cents: 1000 }]);
});

test('circular debts cancel out', () => {
  assert.deepEqual(simplifyDebts([
    { from: 'a', to: 'b', cents: 10 }, { from: 'b', to: 'c', cents: 10 }, { from: 'c', to: 'a', cents: 10 },
  ]), []);
});

test('unrelated pairs are never connected', () => {
  const debts = [{ from: 'a', to: 'b', cents: 1000 }, { from: 'c', to: 'd', cents: 1000 }];
  assert.deepEqual(simplifyDebts(debts), debts);
});

test('making the suggested payment settles the chain', () => {
  const ledger = [expense('b', 1000, ['a']), expense('c', 1000, ['b']), expense('a', 1000, ['c'])];
  assert.deepEqual(simplifyDebts(directDebts(ledger)), []);
});

test('random groups: nets are exact, payments follow debt chains, few payments', () => {
  let seed = 7;
  const rand = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let round = 0; round < 1500; round++) {
    const people = 'abcdefgh'.slice(0, 2 + rand(7)).split('');
    const ledger = Array.from({ length: 1 + rand(15) }, () => {
      const sharing = people.filter(() => rand(2));
      return expense(people[rand(people.length)], 1 + rand(100000), sharing.length ? sharing : [people[0]]);
    });
    const debts = directDebts(ledger);
    const plan = simplifyDebts(debts);
    assert.deepEqual(nonZero(netOf(debts)), nonZero(netBalances(ledger)));
    assert.deepEqual(nonZero(netOf(plan)), nonZero(netBalances(ledger)));
    assert.deepEqual(simplifyDebts(directDebts([...ledger].reverse())), plan);

    const payers = new Set(plan.map(t => t.from));
    assert.ok(plan.every(t => t.cents > 0 && !payers.has(t.to)));
    assert.ok(plan.length <= Math.max(0, new Set(plan.flatMap(t => [t.from, t.to])).size - 1));
    for (const t of plan) {
      const reached = new Set([t.from]);
      for (const id of reached) debts.filter(d => d.from === id).forEach(d => reached.add(d.to));
      assert.ok(reached.has(t.to), 'no debt chain between payer and receiver');
    }
  }
});

import { useState } from 'react';
import { Expense } from '../types';
import ExpenseDetails from './ExpenseDetails';
import ExpenseRow from './ExpenseRow';

export default function ExpenseList({ expenses }: { expenses: Expense[] }) {
  const [viewing, setViewing] = useState<Expense | null>(null);
  return (
    <>
      <ul className="space-y-2">
        {expenses.map(e => <li key={e.id}><ExpenseRow expense={e} showDate onClick={() => setViewing(e)} /></li>)}
      </ul>
      {viewing && <ExpenseDetails expense={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

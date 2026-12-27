import { useAuth } from '../context/AuthContext';
import { Expense } from '../types';
import AddExpenseModal from './AddExpenseModal';
import SettleUpModal from './SettleUpModal';

/** Opens an expense or payment in the right form, read-only unless this user may change it. */
export default function ExpenseDetails({ expense, onClose }: { expense: Expense; onClose: () => void }) {
  const { currentUser } = useAuth();
  const isCreator = expense.creatorId === currentUser?.uid;
  if (expense.type === 'settlement') {
    return <SettleUpModal onClose={onClose} initialExpense={expense} isReadOnly={!(isCreator && expense.paymentMethod !== 'UPI')} />;
  }
  return <AddExpenseModal onClose={onClose} initialExpense={expense} isReadOnly={!(isCreator || expense.payerId === currentUser?.uid)} />;
}

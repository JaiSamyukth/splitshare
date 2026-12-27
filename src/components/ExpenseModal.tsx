import { useAuth } from '../context/AuthContext';
import { Expense } from '../types';
import AddExpenseModal from './AddExpenseModal';
import SettleUpModal from './SettleUpModal';

/** Opens an existing expense or payment, read-only unless the user may change it. */
export default function ExpenseModal({ expense, onClose }: { expense: Expense; onClose: () => void }) {
  const { currentUser } = useAuth();
  if (!currentUser) return null;

  const isCreator = expense.creatorId === currentUser.uid;
  if (expense.type === 'settlement') {
    return <SettleUpModal onClose={onClose} initialExpense={expense} isReadOnly={!isCreator || expense.paymentMethod === 'UPI'} />;
  }
  return <AddExpenseModal onClose={onClose} initialExpense={expense} isReadOnly={!isCreator && expense.payerId !== currentUser.uid} />;
}

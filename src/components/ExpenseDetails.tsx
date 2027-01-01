import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { Expense } from '../types';
import AddExpenseModal from './AddExpenseModal';
import SettleUpModal from './SettleUpModal';

/** Opens an expense or payment in the right form, read-only unless this user may change it. */
export default function ExpenseDetails({ expense, onClose }: { expense: Expense; onClose: () => void }) {
  const { currentUser } = useAuth();
  const { groups } = useData();
  const uid = currentUser?.uid;
  // The forms need the group's members, so an expense from a deleted group, or one the user left, can't be changed.
  const groupGone = !!expense.groupId && !groups.some(g => g.id === expense.groupId && g.members.includes(uid!));
  const isCreator = expense.creatorId === uid;
  if (expense.type === 'settlement') {
    return <SettleUpModal onClose={onClose} initialExpense={expense} isReadOnly={groupGone || !(isCreator && expense.paymentMethod !== 'UPI')} />;
  }
  return <AddExpenseModal onClose={onClose} initialExpense={expense} isReadOnly={groupGone || !(isCreator || expense.payerId === uid)} />;
}

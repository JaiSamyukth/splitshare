import { Fragment, useEffect, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BellRing, HandCoins, Plus, Receipt } from 'lucide-react';
import clsx from 'clsx';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { directChat, useChat } from '../context/ChatContext';
import { Balance, useBalances } from '../hooks/useBalances';
import { formatMoney } from '../utils/currency';
import AddExpenseModal from '../components/AddExpenseModal';
import ChatPanel from '../components/ChatPanel';
import ExpenseList from '../components/ExpenseList';
import SettleUpModal from '../components/SettleUpModal';
import { Avatar, EmptyState, ListSkeleton, Segmented } from '../components/ui';

type Tab = 'expenses' | 'chat';

export default function PersonDetail() {
  const { uid = '' } = useParams();
  const { users, expenses, groups, loading, loadUsers } = useData();
  const { currentUser, userProfile } = useAuth();
  const { isUnread } = useChat();
  const balances = useBalances();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const [settling, setSettling] = useState<Balance | null>(null);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (uid) loadUsers([uid]);
  }, [uid]);

  if (!currentUser) return null;
  const me = currentUser.uid;
  if (uid === me) return <Navigate to="/people" replace />;
  if (loading) return <div className="mx-auto max-w-2xl"><ListSkeleton /></div>;

  const person = users[uid];
  const name = person?.displayName || 'Unknown';
  const firstName = name.split(' ')[0];
  const money = (cents: number) => formatMoney(cents / 100, userProfile?.currency);
  const groupName = (id: string | null) => (id ? groups.find(g => g.id === id)?.name || 'Former group' : 'Just you two');

  const shared = expenses.filter(e => e.splits[me] && e.splits[uid]);
  const parts = balances.filter(b => b.userId === uid);
  const total = parts.reduce((sum, b) => sum + b.cents, 0);
  const chat = directChat(me, uid);
  const tab = (params.get('tab') || 'expenses') as Tab;

  // Only fills in the message box, so nothing is sent until the user presses Send.
  const remind = () => {
    setDraft(`Hi ${firstName}, a reminder that you owe me ${money(total)} on SplitShare.`);
    setParams({ tab: 'chat' }, { replace: true });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center gap-2">
        <Link to="/people" aria-label="Back to people" className="icon-btn -ml-2"><ArrowLeft className="h-5 w-5" /></Link>
        <Avatar name={person?.displayName} photoURL={person?.photoURL} />
        <div className="ml-1 min-w-0 flex-1">
          <h1 className="truncate text-2xl font-bold tracking-tight text-slate-900">{name}</h1>
          <p className={clsx('text-sm', total > 0 ? 'text-positive' : total < 0 ? 'text-negative' : 'text-slate-600')}>
            {total > 0 ? `Owes you ${money(total)}` : total < 0 ? `You owe ${money(total)}` : 'Settled up'}
          </p>
        </div>
        <button type="button" onClick={() => setAdding(true)} className="btn-primary shrink-0"><Plus className="h-4 w-4" /> Expense</button>
      </div>

      <Segmented<Tab>
        label="Sections"
        value={tab}
        onChange={key => { setDraft(''); setParams({ tab: key }, { replace: true }); }}
        options={[
          { key: 'expenses', label: 'Expenses' },
          { key: 'chat', label: 'Chat', unread: tab !== 'chat' && isUnread(chat.id) },
        ]}
      />

      {tab === 'chat' ? (
        <Fragment key={chat.id + draft}><ChatPanel chat={chat} draft={draft} expenses={shared.filter(e => !e.groupId)} /></Fragment>
      ) : (
        <>
          {parts.length > 0 && (
            <div className="card p-4">
              <h2 className="section-title">Balance by group</h2>
              <ul>
                {parts.map(part => (
                  <li key={part.groupId ?? 'direct'} className="flex min-h-14 items-center gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-900">{groupName(part.groupId)}</span>
                      <span className={clsx('text-sm', part.cents > 0 ? 'text-positive' : 'text-negative')}>
                        {part.cents > 0 ? 'Owes you' : 'You owe'} {money(part.cents)}
                      </span>
                    </span>
                    <button type="button" onClick={() => setSettling(part)} className="btn-secondary shrink-0">
                      <HandCoins className="h-4 w-4" /> {part.cents > 0 ? 'Got paid' : 'Pay'}
                    </button>
                  </li>
                ))}
              </ul>
              {total > 0 && <button type="button" onClick={remind} className="btn-secondary mt-2 w-full"><BellRing className="h-4 w-4" /> Remind {firstName}</button>}
            </div>
          )}
          {shared.length > 0
            ? <ExpenseList expenses={shared} />
            : <EmptyState icon={Receipt} title="Nothing shared yet" text={`Add an expense to split it with ${firstName}, no group needed.`} />}
        </>
      )}

      {adding && <AddExpenseModal defaultFriendId={uid} onClose={() => setAdding(false)} />}
      {settling && (
        <SettleUpModal
          prefillUserId={uid}
          prefillAmount={Math.abs(settling.cents) / 100}
          prefillGroupId={settling.groupId}
          prefillReceived={settling.cents > 0}
          onClose={() => setSettling(null)}
        />
      )}
    </div>
  );
}

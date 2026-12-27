import { useEffect, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BellRing, HandCoins, Plus } from 'lucide-react';
import clsx from 'clsx';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { directChat, useChat } from '../context/ChatContext';
import { getCurrencySymbol } from '../utils/currency';
import { balanceWith, sharedExpenses } from '../utils/people';
import AddExpenseModal from '../components/AddExpenseModal';
import Avatar from '../components/Avatar';
import ChatPanel from '../components/ChatPanel';
import ExpenseList from '../components/ExpenseList';
import SettleUpModal from '../components/SettleUpModal';
import Tabs from '../components/Tabs';

export default function PersonDetail() {
  const { uid = '' } = useParams();
  const { users, expenses, groups, loadUsers } = useData();
  const { currentUser, userProfile } = useAuth();
  const { isUnread } = useChat();
  const [params, setParams] = useSearchParams();
  const [modal, setModal] = useState<'expense' | 'settle' | null>(null);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (uid) loadUsers([uid]);
  }, [uid]);

  if (!currentUser) return null;
  const me = currentUser.uid;
  if (uid === me) return <Navigate to="/people" replace />;

  const person = users[uid];
  const name = person?.displayName || 'Unknown';
  const firstName = name.split(' ')[0];
  const symbol = getCurrencySymbol(userProfile?.currency);
  const shared = sharedExpenses(expenses, me, uid);
  const balance = balanceWith(expenses, me, uid);
  const amount = `${symbol}${Math.abs(balance).toFixed(2)}`;
  const owed = balance > 0.005;
  const owing = balance < -0.005;
  const chat = directChat(me, uid);
  const tab = params.get('tab') || 'expenses';
  const mutual = groups.filter(g => g.members.includes(me) && g.members.includes(uid));

  // The reminder is only a draft, so nothing is sent until the user presses Send.
  const remind = () => {
    setDraft(`Hi ${firstName}, a reminder that you owe me ${amount} on SplitShare.`);
    setParams({ tab: 'chat' }, { replace: true });
  };

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div className="flex items-center gap-3">
        <Link to="/people" aria-label="Back to people" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-slate-600"><ArrowLeft className="h-5 w-5" /></Link>
        <Avatar user={person} className="h-11 w-11 text-base" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-bold text-[#044d4b]">{name}</h1>
          <p className={clsx('text-sm', owed ? 'text-[#076c65]' : owing ? 'text-[#b53f3f]' : 'text-slate-600')}>
            {owed ? `Owes you ${amount}` : owing ? `You owe ${amount}` : 'Settled up'}
          </p>
        </div>
      </div>

      <div className="flex gap-2">
        <button onClick={() => setModal('expense')} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--color-brand)] px-4 py-3 text-sm font-semibold text-white"><Plus className="h-4 w-4" /> Expense</button>
        {owed
          ? <button onClick={remind} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700"><BellRing className="h-4 w-4" /> Remind</button>
          : <button onClick={() => setModal('settle')} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700"><HandCoins className="h-4 w-4" /> Pay</button>}
      </div>

      <Tabs
        active={tab}
        onChange={key => { setDraft(''); setParams({ tab: key }, { replace: true }); }}
        tabs={[
          { key: 'expenses', label: 'Expenses' },
          { key: 'chat', label: 'Chat', dot: tab !== 'chat' && isUnread(chat.id) },
        ]}
      />

      {tab === 'chat' ? (
        <ChatPanel key={chat.id + draft} chat={chat} draft={draft} expenses={shared.filter(e => !e.groupId)} />
      ) : (
        <>
          <ExpenseList expenses={shared} showGroup empty={`Nothing shared with ${firstName} yet.`} />
          {mutual.length > 0 && (
            <p className="text-xs text-slate-500">
              Groups in common: {mutual.map((g, i) => <span key={g.id}>{i > 0 && ', '}<Link to={`/groups/${g.id}`} className="font-semibold text-[var(--color-brand)]">{g.name}</Link></span>)}
            </p>
          )}
        </>
      )}

      {modal === 'expense' && <AddExpenseModal defaultFriendId={uid} onClose={() => setModal(null)} />}
      {modal === 'settle' && <SettleUpModal prefillUserId={uid} prefillAmount={owing ? Number(Math.abs(balance).toFixed(2)) : undefined} onClose={() => setModal(null)} />}
    </div>
  );
}

import { Link, useNavigate } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import clsx from 'clsx';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { directChat, useChat } from '../context/ChatContext';
import { useBalances } from '../hooks/useBalances';
import { formatMoney } from '../utils/currency';
import { knownPeople } from '../utils/people';
import { Avatar, EmptyState, ListSkeleton, PageHeader, UnreadDot } from '../components/ui';
import UserPicker from '../components/UserPicker';

export default function People() {
  const { groups, expenses, friends, users, loading } = useData();
  const { currentUser, userProfile } = useAuth();
  const { chatPartners, lastMessages, isUnread } = useChat();
  const balances = useBalances();
  const navigate = useNavigate();
  if (!currentUser) return null;

  const me = currentUser.uid;
  const people = knownPeople(me, groups, expenses, [...chatPartners, ...friends])
    .map(uid => {
      const chatId = directChat(me, uid).id;
      return { uid, last: lastMessages[chatId], unread: isUnread(chatId), cents: balances.filter(b => b.userId === uid).reduce((sum, b) => sum + b.cents, 0) };
    })
    .sort((a, b) =>
      Number(b.unread) - Number(a.unread)
      || (b.last?.createdAt.toMillis() ?? 0) - (a.last?.createdAt.toMillis() ?? 0)
      || Math.abs(b.cents) - Math.abs(a.cents));

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader title="People" subtitle="Split and chat one-to-one, no group needed" />

      <div>
        <h2 className="section-title mb-2">Find someone</h2>
        <UserPicker onPick={u => navigate(`/people/${u.uid}`)} />
      </div>

      {loading ? <ListSkeleton /> : people.length === 0 ? (
        <EmptyState icon={MessageCircle} title="No one here yet" text="Find someone by username to split an expense or start a chat." />
      ) : (
        <ul className="space-y-2">
          {people.map(({ uid, last, unread, cents }) => (
            <li key={uid}>
              <Link to={`/people/${uid}${unread ? '?tab=chat' : ''}`} className="card flex items-center gap-3 p-3 transition-colors hover:border-[var(--color-brand)] sm:p-4">
                <Avatar name={users[uid]?.displayName} photoURL={users[uid]?.photoURL} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-slate-900">{users[uid]?.displayName || 'Unknown'}</span>
                  {last && (
                    <span className={clsx('block truncate text-sm', unread ? 'font-semibold text-slate-900' : 'text-slate-600')}>
                      {last.senderId === me ? 'You: ' : ''}{last.text}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-right">
                  {cents !== 0 ? (
                    <>
                      <span className="block text-xs text-slate-600">{cents > 0 ? 'Owes you' : 'You owe'}</span>
                      <span className={clsx('font-semibold', cents > 0 ? 'text-positive' : 'text-negative')}>{formatMoney(cents / 100, userProfile?.currency)}</span>
                    </>
                  ) : <span className="text-sm text-slate-600">Settled up</span>}
                </span>
                {unread && <UnreadDot />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

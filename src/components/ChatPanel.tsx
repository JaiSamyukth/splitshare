import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { format, isSameDay, isToday, isYesterday } from 'date-fns';
import { Loader2, Receipt, Send, Trash2 } from 'lucide-react';
import clsx from 'clsx';
import { messagesOf, useChat } from '../context/ChatContext';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { formatMoney } from '../utils/currency';
import { ChatRef, Expense, Message } from '../types';
import ExpenseDetails from './ExpenseDetails';
import { useFeedback } from './Feedback';
import { Avatar } from './ui';

const PAGE = 50;
const MAX_LENGTH = 2000;

type Item = { id: string; at: Date; message?: Message; expense?: Expense };

const dayLabel = (d: Date) => (isToday(d) ? 'Today' : isYesterday(d) ? 'Yesterday' : format(d, 'MMM d, yyyy'));

/** A chat with its expenses shown in the same timeline. */
export default function ChatPanel({ chat, expenses, draft = '' }: { chat: ChatRef; expenses: Expense[]; draft?: string }) {
  const { currentUser, userProfile } = useAuth();
  const { users } = useData();
  const { confirm, toast } = useFeedback();
  const { sendMessage, deleteMessage, isUnread, markRead } = useChat();

  const [messages, setMessages] = useState<Message[] | null>(null);
  const [pageSize, setPageSize] = useState(PAGE);
  const [text, setText] = useState(draft);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [viewing, setViewing] = useState<Expense | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => onSnapshot(
    query(messagesOf(chat), orderBy('createdAt', 'desc'), limit(pageSize)),
    snap => {
      setError('');
      setMessages(snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) } as Message)).reverse());
    },
    err => {
      console.error('Could not load messages', err);
      setError('Messages could not be loaded.');
      setMessages([]);
    },
  ), [chat.kind, chat.id, pageSize]);

  const unread = isUnread(chat.id);
  useEffect(() => {
    if (unread) markRead(chat.id);
  }, [unread, chat.id]);

  // Stay at the newest item when one arrives, but not when older ones are loaded.
  const newestId = messages?.[messages.length - 1]?.id;
  useLayoutEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [newestId, messages === null, expenses.length]);

  if (!currentUser) return null;

  const hasEarlier = messages !== null && messages.length === pageSize;

  const items: Item[] = [
    ...(messages || []).map(m => ({ id: m.id, at: m.createdAt.toDate(), message: m })),
    ...expenses.filter(e => e.createdAt?.toDate).map(e => ({ id: e.id, at: e.createdAt.toDate(), expense: e })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  // Expenses older than the loaded messages wait until those messages are loaded too.
  const visible = hasEarlier ? items.slice(items.findIndex(i => i.message)) : items;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError('');
    try {
      await sendMessage(chat, body);
      setText('');
    } catch (err) {
      console.error('Could not send the message', err);
      setError('Your message was not sent. Try again.');
    } finally {
      setSending(false);
    }
  };

  const remove = async (messageId: string) => {
    if (!await confirm({ title: 'Delete message', text: 'This removes it for everyone in the chat.', confirmLabel: 'Delete' })) return;
    try {
      await deleteMessage(chat, messageId);
    } catch (err) {
      console.error('Could not delete the message', err);
      toast('That message could not be deleted.', 'error');
    }
  };

  return (
    <div className="flex h-[calc(100dvh-19.5rem)] min-h-80 flex-col overflow-hidden card">
      <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto p-4">
        {messages === null && <Loader2 className="mx-auto mt-8 h-5 w-5 animate-spin text-slate-400" />}
        {hasEarlier && (
          <button onClick={() => setPageSize(n => n + PAGE)} className="mx-auto block rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
            Show earlier messages
          </button>
        )}
        {messages !== null && visible.length === 0 && !error && (
          <p className="mt-10 text-center text-sm text-slate-500">No messages yet. Say hello.</p>
        )}
        {visible.map((item, i) => {
          const newDay = i === 0 || !isSameDay(visible[i - 1].at, item.at);
          const mine = item.message?.senderId === currentUser.uid;
          const sender = item.message && users[item.message.senderId];
          return (
            <React.Fragment key={item.id}>
              {newDay && <p className="py-2 text-center text-xs font-medium text-slate-500">{dayLabel(item.at)}</p>}
              {item.expense && (
                <button onClick={() => setViewing(item.expense!)} className="mx-auto flex max-w-full items-center gap-2 rounded-full bg-[var(--color-brand-subtle)] px-3 py-1.5 text-xs text-[var(--color-brand-dark)]">
                  <Receipt className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {item.expense.payerId === currentUser.uid ? 'You' : users[item.expense.payerId]?.displayName || 'Someone'} paid {formatMoney(item.expense.amount, userProfile?.currency)} · {item.expense.description}
                  </span>
                </button>
              )}
              {item.message && (
                <div className={clsx('group flex items-end gap-2', mine && 'justify-end')}>
                  {!mine && <Avatar name={sender?.displayName} photoURL={sender?.photoURL} size="sm" />}
                  {mine && (
                    <button onClick={() => remove(item.id)} aria-label="Delete message" className="icon-btn hover:!text-rose-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <div className={clsx('max-w-[75%] rounded-2xl px-3.5 py-2 text-sm', mine ? 'bg-[var(--color-brand)] text-white' : 'bg-slate-100 text-slate-900')}>
                    {!mine && chat.kind === 'group' && <p className="mb-0.5 text-xs font-semibold text-[var(--color-brand)]">{sender?.displayName || 'Former member'}</p>}
                    <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{item.message.text}</p>
                    <p className={clsx('mt-0.5 text-right text-[10px]', mine ? 'text-white/75' : 'text-slate-500')}>{format(item.at, 'p')}</p>
                  </div>
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
      {error && <p role="alert" className="px-4 pb-2 text-xs font-medium text-rose-600">{error}</p>}
      <form onSubmit={send} className="flex items-center gap-2 border-t border-slate-100 p-3">
        <input
          value={text}
          onChange={e => setText(e.target.value)}
          maxLength={MAX_LENGTH}
          placeholder="Message"
          aria-label="Message"
          className="field min-w-0 flex-1"
        />
        <button type="submit" disabled={!text.trim() || sending} aria-label="Send" className="btn-primary w-11 shrink-0 !px-0">
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
      {viewing && <ExpenseDetails expense={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

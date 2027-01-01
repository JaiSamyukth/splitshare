import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from './AuthContext';
import { useData } from './DataContext';
import { ChatRef, Message } from '../types';

interface ChatContextType {
  /** The newest message of each chat, keyed by chat id. */
  lastMessages: Record<string, Message>;
  /** People the user has a direct chat with. */
  chatPartners: string[];
  isUnread: (chatId: string) => boolean;
  markRead: (chatId: string) => Promise<void>;
  sendMessage: (chat: ChatRef, text: string) => Promise<void>;
  deleteMessage: (chat: ChatRef, messageId: string) => Promise<void>;
}

const ChatContext = createContext<ChatContextType | undefined>(undefined);

export const groupChat = (groupId: string): ChatRef => ({ kind: 'group', id: groupId });

/** Both people compute the same id, so there is only ever one chat per pair. */
export const directChat = (a: string, b: string): ChatRef => ({ kind: 'direct', id: [a, b].sort().join('_') });

export const messagesOf = (chat: ChatRef) =>
  collection(db, chat.kind === 'group' ? 'groups' : 'chats', chat.id, 'messages');

export function ChatProvider({ children }: { children: React.ReactNode }) {
  const { currentUser } = useAuth();
  const { groups, loadUsers } = useData();
  const uid = currentUser?.uid;

  const [directChats, setDirectChats] = useState<{ id: string; participants: string[] }[]>([]);
  const [lastMessages, setLastMessages] = useState<Record<string, Message>>({});
  const [reads, setReads] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    if (!uid) return;
    const unsubChats = onSnapshot(
      query(collection(db, 'chats'), where('participants', 'array-contains', uid)),
      snap => setDirectChats(snap.docs.map(d => ({ id: d.id, participants: d.data().participants }))),
      error => console.error('Could not load direct chats', error),
    );
    const unsubReads = onSnapshot(
      collection(db, 'users', uid, 'reads'),
      snap => setReads(Object.fromEntries(
        snap.docs.map(d => [d.id, d.data({ serverTimestamps: 'estimate' }).at.toMillis()]),
      )),
      error => console.error('Could not load read markers', error),
    );
    return () => {
      unsubChats();
      unsubReads();
      setDirectChats([]);
      setLastMessages({});
      setReads(null);
    };
  }, [uid]);

  const chatPartners = useMemo(
    () => directChats.flatMap(c => c.participants).filter(p => p !== uid),
    [directChats, uid],
  );
  const partnerKey = chatPartners.join(',');
  useEffect(() => {
    if (partnerKey) loadUsers(partnerKey.split(','));
  }, [partnerKey]);

  // One small listener per chat. The key keeps them alive when a group changes in other ways.
  const chatKey = uid
    ? [
        ...groups.filter(g => g.members.includes(uid)).map(g => `group:${g.id}`),
        ...directChats.map(c => `direct:${c.id}`),
      ].sort().join(',')
    : '';
  useEffect(() => {
    if (!chatKey) return;
    const unsubs = chatKey.split(',').map(key => {
      const [kind, id] = key.split(':');
      return onSnapshot(
        query(messagesOf({ kind, id } as ChatRef), orderBy('createdAt', 'desc'), limit(1)),
        snap => setLastMessages(prev => {
          const next = { ...prev };
          if (snap.empty) delete next[id];
          else next[id] = { id: snap.docs[0].id, ...snap.docs[0].data({ serverTimestamps: 'estimate' }) } as Message;
          return next;
        }),
        error => console.error(`Could not load the latest message of ${key}`, error),
      );
    });
    return () => unsubs.forEach(unsub => unsub());
  }, [chatKey]);

  const isUnread = (chatId: string) => {
    const last = lastMessages[chatId];
    if (!last || !reads || last.senderId === uid) return false;
    return last.createdAt.toMillis() > (reads[chatId] ?? 0);
  };

  const markRead = async (chatId: string) => {
    if (!uid) return;
    try {
      await setDoc(doc(db, 'users', uid, 'reads', chatId), { at: serverTimestamp() });
    } catch (error) {
      console.error('Could not mark the chat as read', error);
    }
  };

  const sendMessage = async (chat: ChatRef, text: string) => {
    if (!uid) return;
    if (chat.kind === 'direct' && !directChats.some(c => c.id === chat.id)) {
      await setDoc(doc(db, 'chats', chat.id), { participants: chat.id.split('_') });
    }
    await addDoc(messagesOf(chat), { senderId: uid, text, createdAt: serverTimestamp() });
  };

  const deleteMessage = (chat: ChatRef, messageId: string) => deleteDoc(doc(messagesOf(chat), messageId));

  return (
    <ChatContext.Provider value={{ lastMessages, chatPartners, isUnread, markRead, sendMessage, deleteMessage }}>
      {children}
    </ChatContext.Provider>
  );
}

export const useChat = () => {
  const context = useContext(ChatContext);
  if (context === undefined) {
    throw new Error('useChat must be used within a ChatProvider');
  }
  return context;
};

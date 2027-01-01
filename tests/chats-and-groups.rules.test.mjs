import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';

let env;
before(async () => {
  env = await initializeTestEnvironment({
    // Test files run in parallel, so each needs its own data.
    projectId: 'demo-splitshare-chat-rules',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
beforeEach(async () => {
  await env.clearFirestore();
  // a owns the group, b is a member, c is invited, d is a stranger.
  await setDoc(doc(dbFor('a'), 'groups/g'), {
    name: 'Trip', members: ['a'], pendingMembers: ['b', 'c'], createdBy: 'a', createdAt: serverTimestamp(),
  });
  await updateDoc(doc(dbFor('b'), 'groups/g'), { members: ['a', 'b'], pendingMembers: ['c'] });
});
after(() => env.cleanup());

const dbFor = (uid) => env.authenticatedContext(uid).firestore();
const group = (uid) => doc(dbFor(uid), 'groups/g');
const message = (senderId, extra = {}) => ({ senderId, text: 'hi', createdAt: serverTimestamp(), ...extra });
const groupMessages = (uid) => collection(dbFor(uid), 'groups/g/messages');
const directMessages = (uid) => collection(dbFor(uid), 'chats/a_b/messages');

test('only group members can read and write the group chat', async () => {
  await assertSucceeds(addDoc(groupMessages('b'), message('b')));
  await assertSucceeds(getDocs(query(groupMessages('a'), orderBy('createdAt'))));
  for (const outsider of ['c', 'd']) {
    await assertFails(getDocs(groupMessages(outsider)));
    await assertFails(addDoc(groupMessages(outsider), message(outsider)));
  }
});

test('a member who leaves loses the group chat', async () => {
  await assertSucceeds(updateDoc(group('b'), { members: ['a'], pendingMembers: ['c'] }));
  await assertFails(getDocs(groupMessages('b')));
});

test('messages cannot be forged, backdated, empty, too long, edited, or deleted by others', async () => {
  await assertFails(addDoc(groupMessages('b'), message('a')));
  await assertFails(addDoc(groupMessages('b'), message('b', { createdAt: new Date(0) })));
  await assertFails(addDoc(groupMessages('b'), message('b', { text: '' })));
  await assertFails(addDoc(groupMessages('b'), message('b', { text: 'x'.repeat(2001) })));
  const { id } = await addDoc(groupMessages('b'), message('b'));
  await assertFails(updateDoc(doc(groupMessages('b'), id), { text: 'changed' }));
  await assertFails(deleteDoc(doc(groupMessages('a'), id)));
  await assertSucceeds(deleteDoc(doc(groupMessages('b'), id)));
});

test('a direct chat is private to its two people', async () => {
  await assertSucceeds(getDocs(directMessages('a')));
  await assertSucceeds(setDoc(doc(dbFor('a'), 'chats/a_b'), { participants: ['a', 'b'] }));
  await assertSucceeds(setDoc(doc(dbFor('b'), 'chats/a_b'), { participants: ['a', 'b'] }));
  await assertSucceeds(addDoc(directMessages('a'), message('a')));
  await assertSucceeds(getDocs(directMessages('b')));
  await assertSucceeds(getDocs(query(collection(dbFor('b'), 'chats'), where('participants', 'array-contains', 'b'))));
  await assertFails(getDocs(directMessages('d')));
  await assertFails(addDoc(directMessages('d'), message('d')));
  await assertFails(getDoc(doc(dbFor('d'), 'chats/a_b')));
});

test('a direct chat must be listed under its own two people', async () => {
  await assertFails(setDoc(doc(dbFor('a'), 'chats/a_b'), { participants: ['a', 'd'] }));
  await assertFails(setDoc(doc(dbFor('a'), 'chats/b_a'), { participants: ['b', 'a'] }));
  await assertFails(setDoc(doc(dbFor('d'), 'chats/a_b'), { participants: ['a', 'b'] }));
});

test('read markers are private', async () => {
  await assertSucceeds(setDoc(doc(dbFor('a'), 'users/a/reads/g'), { at: serverTimestamp() }));
  await assertSucceeds(getDocs(collection(dbFor('a'), 'users/a/reads')));
  await assertFails(getDocs(collection(dbFor('b'), 'users/a/reads')));
});

test('nobody can add someone to a group without that person accepting', async () => {
  await assertFails(updateDoc(group('a'), { members: ['a', 'b', 'd'] }));
  await assertFails(updateDoc(group('b'), { members: ['a', 'b', 'd'] }));
  await assertFails(setDoc(doc(dbFor('a'), 'groups/h'), {
    name: 'New', members: ['a', 'd'], createdBy: 'a', createdAt: serverTimestamp(),
  }));
  await assertSucceeds(updateDoc(group('b'), { pendingMembers: ['c', 'd'] }));
  await assertSucceeds(updateDoc(group('d'), { members: ['a', 'b', 'd'], pendingMembers: ['c'] }));
});

test('an invited person can only answer their own invite', async () => {
  await assertFails(updateDoc(group('c'), { name: 'Mine' }));
  await assertFails(updateDoc(group('c'), { members: ['c'], pendingMembers: [] }));
  await assertSucceeds(updateDoc(group('c'), { pendingMembers: [] }));
});

test('members can rename the group but only the owner can remove people', async () => {
  await assertSucceeds(updateDoc(group('b'), { name: 'Goa trip' }));
  await assertFails(updateDoc(group('b'), { members: ['b'] }));
  await assertSucceeds(updateDoc(group('a'), { members: ['a'] }));
});

test('ownership can only be handed to a member, by the owner', async () => {
  await assertFails(updateDoc(group('b'), { createdBy: 'b' }));
  await assertFails(updateDoc(group('a'), { createdBy: 'd' }));
  await assertFails(updateDoc(group('a'), { members: ['b'] }));
  await assertSucceeds(updateDoc(group('a'), { createdBy: 'b' }));
  await assertSucceeds(deleteDoc(group('b')));
});

test('expenses saved by the 5.1.1 Play release can still be edited', async () => {
  const expense = {
    description: 'Dinner', amount: 100, date: new Date(), creatorId: 'a', payerId: 'a', groupId: 'g',
    participants: ['a', 'b'], splits: { a: { paid: 100, owed: 50 }, b: { paid: 0, owed: 50 } },
    splitType: 'equal', category: 'General', paymentMethod: 'Cash', notes: '', type: 'expense', createdAt: serverTimestamp(),
  };
  const ref = await assertSucceeds(addDoc(collection(dbFor('a'), 'expenses'), expense));
  await assertSucceeds(updateDoc(doc(dbFor('b'), 'expenses', ref.id), { description: 'Lunch', splitType: 'exact' }));
  await assertFails(updateDoc(doc(dbFor('b'), 'expenses', ref.id), { splitType: 'other' }));
});

test('friends from earlier versions are visible only to the two people, and read-only', async () => {
  await env.withSecurityRulesDisabled((admin) =>
    setDoc(doc(admin.firestore(), 'friendships/f'), { users: ['a', 'b'], status: 'accepted', initiator: 'a', createdAt: new Date() }));
  const friendsOf = (uid, of = uid) => getDocs(query(collection(dbFor(uid), 'friendships'), where('users', 'array-contains', of)));
  await assertSucceeds(friendsOf('b'));
  await assertFails(friendsOf('d', 'a'));
  await assertFails(updateDoc(doc(dbFor('a'), 'friendships/f'), { status: 'pending' }));
  await assertFails(addDoc(collection(dbFor('a'), 'friendships'), { users: ['a', 'c'], status: 'accepted' }));
});

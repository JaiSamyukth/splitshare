import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection, deleteDoc, deleteField, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch,
} from 'firebase/firestore';

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-splitshare-rules',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
beforeEach(() => env.clearFirestore());
after(() => env.cleanup());

const dbFor = (uid) => env.authenticatedContext(uid).firestore();
const profile = (uid, extra = {}) => ({ uid, displayName: 'Asha', photoURL: '', createdAt: serverTimestamp(), ...extra });

function claim(db, uid, username, previous) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'usernames', username), { uid, createdAt: serverTimestamp() });
  if (previous) batch.delete(doc(db, 'usernames', previous));
  batch.update(doc(db, 'users', uid), { username });
  return batch.commit();
}

test('a profile needs no email, and the older app can still create one with it', async () => {
  await assertSucceeds(setDoc(doc(dbFor('a'), 'users/a'), profile('a')));
  await assertSucceeds(setDoc(doc(dbFor('b'), 'users/b'), profile('b', { email: 'b@example.com' })));
  await assertSucceeds(updateDoc(doc(dbFor('b'), 'users/b'), { email: deleteField() }));
});

test('a username can be claimed, then changed, which frees the old one', async () => {
  const [a, b] = [dbFor('a'), dbFor('b')];
  await setDoc(doc(a, 'users/a'), profile('a'));
  await setDoc(doc(b, 'users/b'), profile('b'));
  await assertSucceeds(claim(a, 'a', 'asha'));
  await assertSucceeds(claim(a, 'a', 'asha_rao', 'asha'));
  await assertSucceeds(claim(b, 'b', 'asha'));
});

test("someone else's username can't be taken, released or copied", async () => {
  const [a, b] = [dbFor('a'), dbFor('b')];
  await setDoc(doc(a, 'users/a'), profile('a'));
  await setDoc(doc(b, 'users/b'), profile('b'));
  await claim(a, 'a', 'asha');
  await assertFails(claim(b, 'b', 'asha'));
  await assertFails(deleteDoc(doc(b, 'usernames/asha')));
  await assertFails(updateDoc(doc(b, 'users/b'), { username: 'asha' }));
});

test('the claim and the profile must change together', async () => {
  const a = dbFor('a');
  await setDoc(doc(a, 'users/a'), profile('a'));
  await assertFails(setDoc(doc(a, 'usernames/asha'), { uid: 'a', createdAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(a, 'users/a'), { username: 'asha' }));
  await claim(a, 'a', 'asha');
  await assertFails(deleteDoc(doc(a, 'usernames/asha')));
  await assertFails(updateDoc(doc(a, 'users/a'), { username: deleteField() }));
  // Extra names can't be hoarded.
  await assertFails(claim(a, 'a', 'asha2'));
  await assertSucceeds(updateDoc(doc(a, 'users/a'), { displayName: 'Asha R' }));
});

test('badly formed usernames are refused', async () => {
  const a = dbFor('a');
  await setDoc(doc(a, 'users/a'), profile('a'));
  for (const bad of ['ab', '1asha', 'Asha', 'asha rao', 'a@example.com', 'a'.repeat(21)]) {
    await assertFails(claim(a, 'a', bad));
  }
});

test('usernames can be looked up when signed in, but not listed', async () => {
  const a = dbFor('a');
  await assertSucceeds(getDoc(doc(a, 'usernames/nobody')));
  await assertFails(getDocs(collection(a, 'usernames')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'usernames/nobody')));
});

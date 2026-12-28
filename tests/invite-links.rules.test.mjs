import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  arrayRemove, arrayUnion, collection, deleteField, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch,
} from 'firebase/firestore';

const CODE = 'c0de'.repeat(8);
const WRONG = 'beef'.repeat(8);

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-splitshare-invite-rules',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
// a owns the group and b is a member. d is a stranger.
beforeEach(async () => {
  await env.clearFirestore();
  await setDoc(doc(dbFor('a'), 'groups/g'), {
    name: 'Trip', members: ['a'], pendingMembers: ['b'], createdBy: 'a', createdAt: serverTimestamp(),
  });
  await updateDoc(doc(dbFor('b'), 'groups/g'), { members: ['a', 'b'], pendingMembers: [] });
});
after(() => env.cleanup());

const dbFor = (uid) => env.authenticatedContext(uid).firestore();

function turnOn(uid, code = CODE, invite = { groupId: 'g', groupName: 'Trip' }) {
  const db = dbFor(uid);
  const batch = writeBatch(db);
  batch.set(doc(db, 'invites', code), invite);
  batch.update(doc(db, 'groups/g'), { inviteCode: code });
  return batch.commit();
}
function turnOff(uid) {
  const db = dbFor(uid);
  const batch = writeBatch(db);
  batch.update(doc(db, 'groups/g'), { inviteCode: deleteField() });
  batch.delete(doc(db, 'invites', CODE));
  return batch.commit();
}
function join(uid, code = CODE, added = uid) {
  const db = dbFor(uid);
  const batch = writeBatch(db);
  if (code) batch.set(doc(db, 'invites', code, 'joins', uid), { at: serverTimestamp() });
  batch.update(doc(db, 'groups/g'), { members: arrayUnion(added), pendingMembers: arrayRemove(uid) });
  return batch.commit();
}

test('any member can turn the link on, and a stranger can then join with it', async () => {
  await assertSucceeds(turnOn('b'));
  await assertSucceeds(getDoc(doc(dbFor('d'), 'invites', CODE)));
  await assertFails(getDoc(doc(dbFor('d'), 'groups/g')));
  await assertSucceeds(join('d'));
  await assertSucceeds(getDoc(doc(dbFor('d'), 'groups/g')));
});

test('nobody can join without the right code, or add someone else', async () => {
  await assertFails(join('d'));
  await turnOn('a');
  await assertFails(join('d', null));
  await assertFails(join('d', WRONG));
  await assertFails(join('d', CODE, 'e'));
});

test('joining cannot change anything else about the group', async () => {
  await turnOn('a');
  const db = dbFor('d');
  const batch = writeBatch(db);
  batch.set(doc(db, 'invites', CODE, 'joins', 'd'), { at: serverTimestamp() });
  batch.update(doc(db, 'groups/g'), { members: arrayUnion('d'), name: 'Mine' });
  await assertFails(batch.commit());
});

test('codes cannot be listed', async () => {
  await turnOn('a');
  await assertFails(getDocs(collection(dbFor('d'), 'invites')));
  await assertFails(getDocs(collection(dbFor('a'), 'invites')));
});

test('strangers cannot create a link, and links must match their group', async () => {
  await assertFails(turnOn('d'));
  await assertFails(turnOn('a', CODE, { groupId: 'g', groupName: 'Your bank' }));
  await assertFails(turnOn('a', 'short'));
  await assertFails(updateDoc(doc(dbFor('a'), 'groups/g'), { inviteCode: CODE }));
  await assertFails(setDoc(doc(dbFor('a'), 'invites', CODE), { groupId: 'g', groupName: 'Trip' }));
});

test('only the owner can turn the link off, and it then stops working', async () => {
  await turnOn('b');
  await assertFails(turnOff('b'));
  await assertFails(turnOn('b', WRONG));
  await assertSucceeds(turnOff('a'));
  await assertFails(join('d'));
});

test('a link stops working when the owner removes someone and closes it', async () => {
  await turnOn('a');
  const db = dbFor('a');
  const batch = writeBatch(db);
  batch.update(doc(db, 'groups/g'), { members: ['a'], pendingMembers: [], inviteCode: deleteField() });
  batch.delete(doc(db, 'invites', CODE));
  await assertSucceeds(batch.commit());
  await assertFails(join('b'));
});

test('renaming updates the invite, and deleting the group removes it', async () => {
  await turnOn('a');
  const rename = (db, groupName) => {
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups/g'), { name: 'Goa' });
    batch.update(doc(db, 'invites', CODE), { groupName });
    return batch.commit();
  };
  await assertFails(rename(dbFor('b'), 'Other'));
  await assertSucceeds(rename(dbFor('b'), 'Goa'));

  const db = dbFor('a');
  const batch = writeBatch(db);
  batch.delete(doc(db, 'invites', CODE));
  batch.delete(doc(db, 'groups/g'));
  await assertSucceeds(batch.commit());
});

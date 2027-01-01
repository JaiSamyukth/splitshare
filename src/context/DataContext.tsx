import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { collection, query, where, onSnapshot, addDoc, serverTimestamp, doc, updateDoc, deleteDoc, getDoc, getDocs, orderBy, limit, writeBatch, deleteField, arrayUnion, arrayRemove } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from './AuthContext';
import { Expense, Group, Invite, User } from '../types';
import { normalizeExpense } from '../utils/balances';
import { normalizeUsername } from '../utils/username';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrorHandler';

interface DataContextType {
  /** True until the first expenses and groups arrive, so empty lists aren't mistaken for no data. */
  loading: boolean;
  /** Expenses the current user has a part in. */
  expenses: Expense[];
  /** Every expense in each group. A group is missing until its expenses load, or if they can't be read. */
  groupLedgers: Record<string, Expense[]>;
  groups: Group[];
  /** People the user became friends with in earlier versions of the app. */
  friends: string[];
  users: Record<string, User>;
  addExpense: (expense: Omit<Expense, 'id' | 'createdAt'>) => Promise<void>;
  editExpense: (id: string, expense: Partial<Omit<Expense, 'id' | 'createdAt'>>) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;
  createGroup: (name: string, memberIds: string[]) => Promise<void>;
  /** Up to 6 other people whose username starts with the text. Throws if the search fails. */
  searchUsersByUsername: (text: string) => Promise<User[]>;
  /** The person with exactly this username, or null. Throws if the lookup fails. */
  getUserByUsername: (username: string) => Promise<User | null>;
  acceptGroupInvite: (groupId: string) => Promise<void>;
  rejectGroupInvite: (groupId: string) => Promise<void>;
  removeGroupMember: (groupId: string, memberId: string) => Promise<void>;
  inviteToGroup: (groupId: string, memberIds: string[]) => Promise<void>;
  deleteGroup: (groupId: string) => Promise<void>;
  renameGroup: (groupId: string, name: string) => Promise<void>;
  transferGroup: (groupId: string, ownerId: string) => Promise<void>;
  turnOnInviteLink: (groupId: string) => Promise<void>;
  turnOffInviteLink: (groupId: string) => Promise<void>;
  /** The group behind an invite link, or null if the link is off or wrong. */
  getInvite: (code: string) => Promise<Invite | null>;
  joinByLink: (code: string, groupId: string) => Promise<void>;
  /** Fetches profiles that are not loaded yet, for people outside the user's groups and expenses. */
  loadUsers: (ids: string[]) => Promise<void>;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { currentUser, userProfile } = useAuth();
  const [myExpenses, setMyExpenses] = useState<Expense[]>([]);
  const [groupLedgers, setGroupLedgers] = useState<Record<string, Expense[]>>({});
  const [groups, setGroups] = useState<Group[]>([]);
  const [friends, setFriends] = useState<string[]>([]);
  const [fetchedUsers, setUsers] = useState<Record<string, User>>({});

  // Fetched profiles aren't refreshed, so take the signed-in user's from where they edit it.
  const users = useMemo(
    () => (userProfile ? { ...fetchedUsers, [userProfile.uid]: userProfile } : fetchedUsers),
    [fetchedUsers, userProfile],
  );

  const [expensesLoaded, setExpensesLoaded] = useState(false);
  const [groupsLoaded, setGroupsLoaded] = useState(false);

  useEffect(() => {
    setExpensesLoaded(false);
    setGroupsLoaded(false);
    if (!currentUser) {
      setMyExpenses([]);
      setGroups([]);
      setFriends([]);
      setUsers({});
      return;
    }

    const uid = currentUser.uid;

    // Listen to expenses
    const qExpenses = query(collection(db, 'expenses'), where('participants', 'array-contains', uid));
    const unsubExpenses = onSnapshot(qExpenses, (snapshot) => {
      const exps = snapshot.docs.map(doc => normalizeExpense({ id: doc.id, ...doc.data() } as Expense));
      setMyExpenses(exps);
      setExpensesLoaded(true);
    }, (error) => {
      setExpensesLoaded(true);
      handleFirestoreError(error, OperationType.LIST, 'expenses');
    });

    // Listen to groups (where user is a member or pending member)
    const qGroups = query(collection(db, 'groups'), where('members', 'array-contains', uid));
    const qPendingGroups = query(collection(db, 'groups'), where('pendingMembers', 'array-contains', uid));
    
    const unsubGroups = onSnapshot(qGroups, { includeMetadataChanges: true }, (snapshot) => {
      // A group just joined or created shows up locally before the server has saved it.
      // Loading its expenses and chat that early is refused, so wait for the save.
      if (snapshot.metadata.hasPendingWrites) return;
      setGroups(prev => {
        const newGroups = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Group));
        // Merge with pending groups to avoid duplicates if any
        const pending = prev.filter(g => g.pendingMembers?.includes(uid));
        const merged = [...newGroups, ...pending.filter(p => !newGroups.find(n => n.id === p.id))];
        return merged;
      });
      setGroupsLoaded(true);
    }, (error) => {
      setGroupsLoaded(true);
      handleFirestoreError(error, OperationType.LIST, 'groups');
    });

    const unsubPendingGroups = onSnapshot(qPendingGroups, (snapshot) => {
      setGroups(prev => {
        const newPendingGroups = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Group));
        const memberGroups = prev.filter(g => g.members.includes(uid));
        const merged = [...memberGroups, ...newPendingGroups.filter(p => !memberGroups.find(m => m.id === p.id))];
        return merged;
      });
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'groups'));

    const unsubFriends = onSnapshot(query(collection(db, 'friendships'), where('users', 'array-contains', uid)), (snapshot) => {
      setFriends(snapshot.docs
        .filter(d => d.data().status === 'accepted')
        .flatMap(d => (d.data().users as string[]).filter(id => id !== uid)));
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'friendships'));

    return () => {
      unsubFriends();
      unsubExpenses();
      unsubGroups();
      unsubPendingGroups();
    };
  }, [currentUser]);

  // Simplifying debts needs every expense in a group, not only the ones the
  // current user took part in.
  const memberGroupIds = currentUser
    ? groups.filter(g => g.members.includes(currentUser.uid)).map(g => g.id).sort().join(',')
    : '';
  useEffect(() => {
    if (!memberGroupIds) return;
    const dropLedger = (groupId: string) =>
      setGroupLedgers(({ [groupId]: _, ...rest }) => rest);

    const unsubscribes = memberGroupIds.split(',').map(groupId =>
      onSnapshot(
        query(collection(db, 'expenses'), where('groupId', '==', groupId)),
        (snapshot) => setGroupLedgers(prev => ({
          ...prev,
          [groupId]: snapshot.docs.map(doc => normalizeExpense({ id: doc.id, ...doc.data() } as Expense)),
        })),
        (error) => {
          console.error(`Could not load all expenses for group ${groupId}`, error);
          dropLedger(groupId);
        },
      ),
    );
    return () => {
      unsubscribes.forEach(unsubscribe => unsubscribe());
      setGroupLedgers({});
    };
  }, [currentUser, memberGroupIds]);

  const expenses = useMemo(() => {
    const byId = new Map<string, Expense>(myExpenses.map(e => [e.id, e]));
    // Older expenses can leave the payer out of `participants`, so the payer
    // only finds them through the group.
    Object.values(groupLedgers).flat().forEach((e: Expense) => {
      if (currentUser && e.splits[currentUser.uid]) byId.set(e.id, e);
    });
    return [...byId.values()].sort((a, b) => b.date?.toMillis() - a.date?.toMillis());
  }, [myExpenses, groupLedgers, currentUser]);

  // Fetch users involved in friendships, groups, expenses
  useEffect(() => {
    if (!currentUser) return;
    
    const fetchUsers = async () => {
      const userIds = new Set<string>();
      userIds.add(currentUser.uid);
      friends.forEach(u => userIds.add(u));
      
      groups.forEach(g => {
        g.members.forEach(u => userIds.add(u));
        g.pendingMembers?.forEach(u => userIds.add(u));
      });
      [...expenses, ...Object.values(groupLedgers).flat()].forEach(e => Object.keys(e.splits).forEach(u => userIds.add(u)));

      const newUsers = { ...fetchedUsers };
      let updated = false;

      for (const uid of userIds) {
        if (!newUsers[uid]) {
          try {
            // We can't query by ID easily without multiple getDocs, but we can just listen or fetch
            // For simplicity, we fetch them individually if missing.
            const q = query(collection(db, 'users'), where('uid', '==', uid));
            const snap = await getDocs(q);
            if (!snap.empty) {
              newUsers[uid] = snap.docs[0].data() as User;
              updated = true;
            }
          } catch (error) {
            handleFirestoreError(error, OperationType.GET, `users/${uid}`);
          }
        }
      }

      if (updated) {
        setUsers(prev => ({ ...prev, ...newUsers }));
      }
    };

    fetchUsers();
  }, [groups, expenses, groupLedgers, friends, currentUser]);

  const addExpense = async (expense: Omit<Expense, 'id' | 'createdAt'>) => {
    try {
      await addDoc(collection(db, 'expenses'), {
        ...expense,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'expenses');
      throw error;
    }
  };

  const editExpense = async (id: string, expense: Partial<Omit<Expense, 'id' | 'createdAt'>>) => {
    try {
      await updateDoc(doc(db, 'expenses', id), expense);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `expenses/${id}`);
      throw error;
    }
  };

  const deleteExpense = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'expenses', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `expenses/${id}`);
      throw error;
    }
  };

  const uid = currentUser?.uid;
  const searchUsersByUsername = useCallback(async (text: string): Promise<User[]> => {
    const prefix = normalizeUsername(text);
    if (!prefix) return [];
    const maxResults = 6;
    const snap = await getDocs(query(
      collection(db, 'users'),
      where('username', '>=', prefix),
      where('username', '<', prefix + '\uf8ff'),
      orderBy('username'),
      limit(maxResults + 1), // One spare, because the signed-in user is dropped below.
    ));
    return snap.docs.map(d => d.data() as User).filter(u => u.uid !== uid).slice(0, maxResults);
  }, [uid]);

  const getUserByUsername = useCallback(async (username: string): Promise<User | null> => {
    const snap = await getDocs(query(collection(db, 'users'), where('username', '==', normalizeUsername(username)), limit(1)));
    return snap.empty ? null : snap.docs[0].data() as User;
  }, []);

  const createGroup = async (name: string, memberIds: string[]) => {
    if (!currentUser) return;
    try {
      await addDoc(collection(db, 'groups'), {
        name,
        members: [currentUser.uid],
        pendingMembers: [...new Set(memberIds.filter(id => id !== currentUser.uid))],
        createdBy: currentUser.uid,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'groups');
      throw error;
    }
  };

  const acceptGroupInvite = async (groupId: string) => {
    if (!currentUser) return;
    try {
      const group = groups.find(g => g.id === groupId);
      if (!group) return;
      
      const newPending = (group.pendingMembers || []).filter(id => id !== currentUser.uid);
      const newMembers = [...new Set([...group.members, currentUser.uid])];
      
      await updateDoc(doc(db, 'groups', groupId), {
        members: newMembers,
        pendingMembers: newPending
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `groups/${groupId}`);
      throw error;
    }
  };

  const rejectGroupInvite = async (groupId: string) => {
    if (!currentUser) return;
    try {
      const group = groups.find(g => g.id === groupId);
      if (!group) return;
      
      const newPending = (group.pendingMembers || []).filter(id => id !== currentUser.uid);
      
      await updateDoc(doc(db, 'groups', groupId), {
        pendingMembers: newPending
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `groups/${groupId}`);
      throw error;
    }
  };

  const removeGroupMember = async (groupId: string, memberId: string) => {
    if (!currentUser) return;
    try {
      const group = groups.find(g => g.id === groupId);
      if (!group) return;
      
      const newMembers = group.members.filter(id => id !== memberId);
      const newPending = (group.pendingMembers || []).filter(id => id !== memberId);
      
      // Someone who was removed could otherwise walk back in with the old link.
      const closesLink = group.inviteCode && group.members.includes(memberId) && memberId !== currentUser.uid;

      const batch = writeBatch(db);
      batch.update(doc(db, 'groups', groupId), {
        members: newMembers,
        pendingMembers: newPending,
        ...(closesLink && { inviteCode: deleteField() })
      });
      if (closesLink) batch.delete(doc(db, 'invites', group.inviteCode!));
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `groups/${groupId}`);
      throw error;
    }
  };

  const inviteToGroup = async (groupId: string, memberIds: string[]) => {
    if (!currentUser) return;
    try {
      const group = groups.find(g => g.id === groupId);
      if (!group) return;
      
      const currentPending = group.pendingMembers || [];
      const newPending = [...new Set([...currentPending, ...memberIds])];
      
      await updateDoc(doc(db, 'groups', groupId), {
        pendingMembers: newPending
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `groups/${groupId}`);
      throw error;
    }
  };

  const deleteGroup = async (groupId: string) => {
    if (!currentUser) return;
    try {
      const inviteCode = groups.find(g => g.id === groupId)?.inviteCode;
      const batch = writeBatch(db);
      if (inviteCode) batch.delete(doc(db, 'invites', inviteCode));
      batch.delete(doc(db, 'groups', groupId));
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `groups/${groupId}`);
      throw error;
    }
  };

  const updateGroup = async (groupId: string, data: Partial<Group>) => {
    try {
      await updateDoc(doc(db, 'groups', groupId), data);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `groups/${groupId}`);
      throw error;
    }
  };

  const renameGroup = async (groupId: string, name: string) => {
    const inviteCode = groups.find(g => g.id === groupId)?.inviteCode;
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', groupId), { name });
    if (inviteCode) batch.update(doc(db, 'invites', inviteCode), { groupName: name });
    await batch.commit();
  };
  const transferGroup = (groupId: string, ownerId: string) => updateGroup(groupId, { createdBy: ownerId });

  const turnOnInviteLink = async (groupId: string) => {
    const group = groups.find(g => g.id === groupId);
    if (!group || group.inviteCode) return;
    const code = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    const batch = writeBatch(db);
    batch.set(doc(db, 'invites', code), { groupId, groupName: group.name });
    batch.update(doc(db, 'groups', groupId), { inviteCode: code });
    await batch.commit();
  };

  const turnOffInviteLink = async (groupId: string) => {
    const inviteCode = groups.find(g => g.id === groupId)?.inviteCode;
    if (!inviteCode) return;
    const batch = writeBatch(db);
    batch.update(doc(db, 'groups', groupId), { inviteCode: deleteField() });
    batch.delete(doc(db, 'invites', inviteCode));
    await batch.commit();
  };

  const getInvite = useCallback(async (code: string): Promise<Invite | null> => {
    const snap = await getDoc(doc(db, 'invites', code));
    return snap.exists() ? snap.data() as Invite : null;
  }, []);

  const joinByLink = async (code: string, groupId: string) => {
    if (!currentUser) return;
    const batch = writeBatch(db);
    // The rules accept the join because this record sits under the secret code.
    batch.set(doc(db, 'invites', code, 'joins', currentUser.uid), { at: serverTimestamp() });
    batch.update(doc(db, 'groups', groupId), {
      members: arrayUnion(currentUser.uid),
      pendingMembers: arrayRemove(currentUser.uid),
    });
    await batch.commit();
  };

  const loadUsers = async (ids: string[]) => {
    const found: Record<string, User> = {};
    await Promise.all(ids.filter(id => !users[id]).map(async id => {
      try {
        const snap = await getDoc(doc(db, 'users', id));
        if (snap.exists()) found[id] = snap.data() as User;
      } catch (error) {
        console.error(`Could not load user ${id}`, error);
      }
    }));
    if (Object.keys(found).length > 0) setUsers(prev => ({ ...prev, ...found }));
  };

  return (
    <DataContext.Provider value={{ 
      loading: !expensesLoaded || !groupsLoaded,
      expenses, groupLedgers, groups, friends, users, 
      addExpense, editExpense, deleteExpense, searchUsersByUsername, getUserByUsername,
      createGroup, acceptGroupInvite, rejectGroupInvite,
      removeGroupMember, inviteToGroup, deleteGroup,
      renameGroup, transferGroup, loadUsers,
      turnOnInviteLink, turnOffInviteLink, getInvite, joinByLink
    }}>
      {children}
    </DataContext.Provider>
  );
}

export const useData = () => {
  const context = useContext(DataContext);
  if (context === undefined) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
};

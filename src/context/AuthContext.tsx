import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  User as FirebaseUser,
  onAuthStateChanged,
  signInWithPopup,
  signInWithCredential,
  GoogleAuthProvider,
} from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import {
  deleteField, disableNetwork, doc, enableNetwork, getDoc, runTransaction, serverTimestamp, setDoc, updateDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase';
import { User } from '../types';
import { getSignInErrorMessage } from '../utils/authErrors';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrorHandler';
import { UsernameTakenError } from '../utils/username';

type EditableProfile = Partial<Pick<User, 'displayName' | 'photoURL' | 'currency' | 'language' | 'upiId'>>;

interface AuthContextType {
  currentUser: FirebaseUser | null;
  userProfile: User | null;
  /** True until we know who is signed in and their profile has loaded or failed. */
  loading: boolean;
  /** Set when someone is signed in but their profile couldn't be loaded or created. */
  profileFailed: boolean;
  loginError: string | null;
  login: () => Promise<void>;
  logout: () => Promise<void>;
  retryProfile: () => Promise<void>;
  updateUserProfile: (data: EditableProfile) => Promise<void>;
  isUsernameAvailable: (username: string) => Promise<boolean>;
  /** Sets or changes the signed-in user's username. Throws UsernameTakenError. */
  claimUsername: (username: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

async function loadOrCreateProfile(user: FirebaseUser): Promise<User> {
  const userRef = doc(db, 'users', user.uid);
  const userSnap = await getDoc(userRef);

  if (!userSnap.exists()) {
    // The email stays in Firebase Auth: profiles are readable by other users.
    const newUser: User = {
      uid: user.uid,
      displayName: user.displayName?.trim().slice(0, 99) || 'Anonymous',
      photoURL: user.photoURL || '',
      createdAt: serverTimestamp(),
    };
    await setDoc(userRef, newUser);
    return newUser;
  }

  const { email, ...profile } = userSnap.data() as User & { email?: string };
  if (email !== undefined) {
    // Profiles made before usernames existed hold the email. Clearing it must not block sign-in.
    updateDoc(userRef, { email: deleteField() }).catch((error) =>
      console.warn('Could not clear the email from the profile:', error),
    );
  }
  return profile;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileFailed, setProfileFailed] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  // Only the latest load may set state, so a slow one can't restore a signed-out user's profile.
  const latestLoad = useRef(0);

  const loadProfile = useCallback(async (user: FirebaseUser | null) => {
    const load = ++latestLoad.current;
    setCurrentUser(user);
    setUserProfile(null);
    setProfileFailed(false);
    setLoading(user !== null);
    if (!user) return;

    try {
      const profile = await loadOrCreateProfile(user);
      if (load === latestLoad.current) setUserProfile(profile);
    } catch (error) {
      console.error('Could not load the profile:', error);
      if (load === latestLoad.current) setProfileFailed(true);
    } finally {
      if (load === latestLoad.current) setLoading(false);
    }
  }, []);

  useEffect(() => onAuthStateChanged(auth, loadProfile), [loadProfile]);

  const retryProfile = async () => {
    setLoading(true);
    // After a failure Firestore waits up to a minute before reconnecting, and reads fail until
    // then. Restarting the network makes it reconnect now.
    await disableNetwork(db);
    await enableNetwork(db);
    await loadProfile(auth.currentUser);
  };

  const login = async () => {
    setLoginError(null);
    try {
      if (Capacitor.isNativePlatform()) {
        // Native Android: use Capacitor Firebase Authentication plugin
        // skipNativeAuth: true means the plugin only does Google Sign-In
        // and returns the credential for us to use with the web Firebase SDK
        const result = await FirebaseAuthentication.signInWithGoogle();
        const idToken = result.credential?.idToken;
        const accessToken = result.credential?.accessToken;
        if (!idToken && !accessToken) {
          throw new Error('Google Sign-In did not return a valid credential.');
        }
        await signInWithCredential(auth, GoogleAuthProvider.credential(idToken || null, accessToken || undefined));
      } else {
        await signInWithPopup(auth, googleProvider);
      }
    } catch (error) {
      console.error('Error logging in:', error);
      setLoginError(getSignInErrorMessage(error));
    }
  };

  const logout = async () => {
    if (Capacitor.isNativePlatform()) {
      // A failure here must not leave the person signed in to the app.
      await FirebaseAuthentication.signOut().catch((error) => console.error('Error signing out of Google:', error));
    }
    try {
      await auth.signOut();
    } catch (error) {
      console.error('Error logging out:', error);
    }
  };

  const updateUserProfile = async (data: EditableProfile) => {
    if (!currentUser || !userProfile) return;
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), data);
      setUserProfile((profile) => profile && { ...profile, ...data });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${currentUser.uid}`);
    }
  };

  const isUsernameAvailable = useCallback(
    async (username: string) => {
      const snap = await getDoc(doc(db, 'usernames', username));
      return !snap.exists() || snap.data().uid === currentUser?.uid;
    },
    [currentUser],
  );

  const claimUsername = async (username: string) => {
    if (!currentUser) return;
    const { uid } = currentUser;
    const userRef = doc(db, 'users', uid);
    const claimRef = doc(db, 'usernames', username);

    // usernames/{username} makes each name unique; users/{uid}.username makes people searchable.
    // The rules only accept the two changing together.
    await runTransaction(db, async (tx) => {
      const [userSnap, claimSnap] = [await tx.get(userRef), await tx.get(claimRef)];
      const previous = userSnap.data()?.username as string | undefined;
      if (claimSnap.exists() && claimSnap.data().uid !== uid) throw new UsernameTakenError(username);
      if (previous === username) return;

      if (!claimSnap.exists()) tx.set(claimRef, { uid, createdAt: serverTimestamp() });
      if (previous) tx.delete(doc(db, 'usernames', previous));
      tx.update(userRef, { username });
    });
    setUserProfile((profile) => profile && { ...profile, username });
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser, userProfile, loading, profileFailed, loginError,
        login, logout, retryProfile, updateUserProfile, isUsernameAvailable, claimUsername,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

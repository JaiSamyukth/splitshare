import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import UsernameField from '../components/UsernameField';
import { getUsernameProblem, usernameFromName, UsernameTakenError } from '../utils/username';

/** Shown after sign-in to anyone who doesn't have a username yet. */
export default function ChooseUsername() {
  const { userProfile, claimUsername, isUsernameAvailable, logout } = useAuth();
  const [username, setUsername] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  // Start with a free name based on the display name, unless they are already typing.
  useEffect(() => {
    const base = usernameFromName(userProfile?.displayName || '');
    if (!base) return;
    let stale = false;
    (async () => {
      try {
        const suggestion = (await isUsernameAvailable(base)) ? base : `${base}${Math.floor(100 + Math.random() * 900)}`;
        if (!stale) setUsername((typed) => typed || suggestion);
      } catch {
        // No suggestion; they can still type one.
      }
    })();
    return () => {
      stale = true;
    };
  }, [userProfile?.displayName, isUsernameAvailable]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || getUsernameProblem(username)) return;
    setIsSaving(true);
    setError('');
    try {
      await claimUsername(username);
    } catch (err) {
      console.error('Could not save the username:', err);
      setError(err instanceof UsernameTakenError ? err.message : "Couldn't save your username. Please try again.");
      setIsSaving(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-8 py-10">
      <form onSubmit={handleSubmit} className="w-full max-w-sm">
        <h1 className="mb-2 text-3xl font-bold tracking-tight text-[#1a2d2a]">Choose a username</h1>
        <p className="mb-8 text-[#6e8581]">
          Friends add you with it, so your email stays private. You can change it later in Settings.
        </p>
        <label htmlFor="username" className="mb-1.5 block text-sm font-medium text-slate-600">Username</label>
        <UsernameField id="username" value={username} onChange={setUsername} autoFocus />
        {error && <p role="alert" className="mt-3 text-sm font-medium text-rose-600">{error}</p>}
        <button
          type="submit"
          disabled={isSaving || !username || getUsernameProblem(username) !== null}
          className="mt-6 w-full rounded-xl gradient-brand px-4 py-3.5 text-sm font-semibold text-white transition-all active-bounce disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSaving ? 'Saving…' : 'Continue'}
        </button>
        <button type="button" onClick={logout} className="mt-3 w-full py-2 text-sm font-medium text-slate-500 hover:text-slate-700">
          Sign out
        </button>
      </form>
    </main>
  );
}

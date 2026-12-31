import { useEffect, useState } from 'react';
import { Loader2, Search, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import { useData } from '../context/DataContext';
import { User } from '../types';
import { suggestedPeople } from '../utils/people';
import { normalizeUsername } from '../utils/username';

interface UserPickerProps {
  onPick: (user: User) => void | Promise<void>;
  /** Text such as "Already in the group" to show a match that can't be picked. */
  blockedReason?: (user: User) => string | null;
  disabled?: boolean;
  /** Offer people the user already splits with until they start typing. */
  suggest?: boolean;
}

const MAX_SUGGESTIONS = 5;

/** Finds people by username. Shows matches while typing; picking one calls onPick. */
export default function UserPicker({ onPick, blockedReason, disabled, suggest }: UserPickerProps) {
  const { searchUsersByUsername, groups, expenses, friends, users } = useData();
  const { chatPartners } = useChat();
  const { currentUser } = useAuth();
  const [text, setText] = useState('');
  const [matches, setMatches] = useState<User[] | null>(null);
  const [error, setError] = useState('');
  const [pickingUid, setPickingUid] = useState<string | null>(null);

  const username = normalizeUsername(text);
  const looksLikeEmail = username.includes('@');

  useEffect(() => {
    setMatches(null);
    setError('');
    if (!username || looksLikeEmail) return;

    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const found = await searchUsersByUsername(username);
        if (!stale) setMatches(found);
      } catch (err) {
        console.error('Username search failed:', err);
        if (!stale) setError("Couldn't search. Check your connection and try again.");
      }
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [username, looksLikeEmail, searchUsersByUsername]);

  const pick = async (user: User) => {
    if (disabled || pickingUid || blockedReason?.(user)) return;
    setPickingUid(user.uid);
    setError('');
    try {
      await onPick(user);
      setText('');
    } catch (err) {
      console.error('Could not add user:', err);
      setError(`Couldn't add ${user.displayName}. Please try again.`);
    } finally {
      setPickingUid(null);
    }
  };

  const suggestions = suggest && currentUser && !text
    ? suggestedPeople(currentUser.uid, groups, expenses, [...chatPartners, ...friends])
        .map(id => users[id])
        .filter(user => user && !blockedReason?.(user))
        .slice(0, MAX_SUGGESTIONS)
    : [];
  const shown = suggestions.length > 0 ? suggestions : matches || [];

  return (
    <div>
      <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 transition-all focus-within:border-[var(--color-brand)] focus-within:ring-2 focus-within:ring-[var(--color-brand)]/20">
        <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault(); // Don't submit a surrounding form.
            const exact = matches?.find((user) => user.username === username);
            if (exact) pick(exact);
          }}
          disabled={disabled}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Search by username"
          aria-label="Search by username"
          className="w-full bg-transparent focus:shadow-none! py-2.5 text-base sm:text-sm outline-none placeholder:text-slate-400"
        />
      </div>

      <div aria-live="polite">
        {looksLikeEmail && (
          <p className="mt-2 px-1 text-xs text-slate-500">People are added by username, not email. Ask them for theirs.</p>
        )}
        {error && <p className="mt-2 px-1 text-xs font-medium text-rose-600">{error}</p>}
        {matches?.length === 0 && (
          <p className="mt-2 px-1 text-xs text-slate-500">No usernames start with @{username}.</p>
        )}
      </div>

      {suggestions.length > 0 && <p className="mt-3 px-1 text-sm text-slate-600">People you know</p>}
      {shown.length > 0 && (
        <ul className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {shown.map((user) => {
            const blocked = blockedReason?.(user);
            return (
              <li key={user.uid}>
                <button
                  type="button"
                  onClick={() => pick(user)}
                  disabled={disabled || Boolean(blocked) || pickingUid !== null}
                  className="flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-slate-50 disabled:opacity-60 disabled:hover:bg-white"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-200 text-xs font-bold text-slate-600">
                    {user.photoURL ? (
                      <img src={user.photoURL} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                    ) : (
                      user.displayName?.[0]?.toUpperCase()
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-700">{user.displayName}</span>
                    {user.username && <span className="block truncate text-xs text-slate-500">@{user.username}</span>}
                  </span>
                  {blocked ? (
                    <span className="shrink-0 text-xs text-slate-500">{blocked}</span>
                  ) : pickingUid === user.uid ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--color-brand)]" />
                  ) : (
                    <UserPlus className="h-4 w-4 shrink-0 text-[var(--color-brand)]" aria-hidden="true" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

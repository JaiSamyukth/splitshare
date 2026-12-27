import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { getUsernameProblem, normalizeUsername, USERNAME_MAX_LENGTH } from '../utils/username';

interface UsernameFieldProps {
  id: string;
  /** The normalized username. */
  value: string;
  onChange: (username: string) => void;
  autoFocus?: boolean;
}

type Availability = 'checking' | 'available' | 'taken' | 'unknown';

/** Username input that says, as you type, whether the name is valid and free. */
export default function UsernameField({ id, value, onChange, autoFocus }: UsernameFieldProps) {
  const { userProfile, isUsernameAvailable } = useAuth();
  const [availability, setAvailability] = useState<Availability>('unknown');

  const isCurrent = value === userProfile?.username;
  const problem = value ? getUsernameProblem(value) : null;
  const shouldCheck = Boolean(value) && !problem && !isCurrent;

  useEffect(() => {
    if (!shouldCheck) return;
    let stale = false;
    setAvailability('checking');
    const timer = setTimeout(async () => {
      try {
        const free = await isUsernameAvailable(value);
        if (!stale) setAvailability(free ? 'available' : 'taken');
      } catch {
        // Saving checks again, so a failed check only loses the early hint.
        if (!stale) setAvailability('unknown');
      }
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [value, shouldCheck, isUsernameAvailable]);

  let hint = 'Friends use this to find and add you.';
  let hintColor = 'text-slate-500';
  if (problem) {
    hint = problem;
    hintColor = 'text-rose-600';
  } else if (shouldCheck && availability === 'checking') {
    hint = 'Checking…';
  } else if (shouldCheck && availability === 'taken') {
    hint = `@${value} is already taken.`;
    hintColor = 'text-rose-600';
  } else if (shouldCheck && availability === 'available') {
    hint = `@${value} is available.`;
    hintColor = 'text-emerald-600';
  }

  return (
    <div>
      <div className="flex items-center rounded-xl border border-slate-300 bg-white transition-all focus-within:border-[var(--color-brand)] focus-within:ring-2 focus-within:ring-[var(--color-brand)]/20">
        <span className="pl-3 text-sm text-slate-400" aria-hidden="true">@</span>
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => onChange(normalizeUsername(e.target.value))}
          maxLength={USERNAME_MAX_LENGTH + 1}
          autoFocus={autoFocus}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="username"
          aria-describedby={`${id}-hint`}
          aria-invalid={Boolean(problem) || (shouldCheck && availability === 'taken')}
          className="w-full bg-transparent focus:shadow-none! p-2.5 sm:p-3 pl-1 sm:pl-1 text-base sm:text-sm outline-none placeholder:text-slate-400"
          required
        />
      </div>
      <p id={`${id}-hint`} aria-live="polite" className={`mt-1 text-xs ${hintColor}`}>{hint}</p>
    </div>
  );
}

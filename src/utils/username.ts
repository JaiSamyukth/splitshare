// Keep in step with isValidUsername() in firestore.rules.
const USERNAME_PATTERN = /^[a-z][a-z0-9_]{2,19}$/;

export const USERNAME_MAX_LENGTH = 20;

export class UsernameTakenError extends Error {
  constructor(username: string) {
    super(`@${username} is already taken.`);
    this.name = 'UsernameTakenError';
  }
}

/** Turns what someone typed ("@Asha ") into the stored form ("asha"). */
export function normalizeUsername(input: string): string {
  return input.trim().replace(/^@/, '').toLowerCase();
}

/** Returns why a normalized username can't be used, or null if it is fine. */
export function getUsernameProblem(username: string): string | null {
  if (USERNAME_PATTERN.test(username)) return null;
  if (/[^a-z0-9_]/.test(username)) return 'Use only letters, numbers and underscores.';
  if (/^[^a-z]/.test(username)) return 'Start with a letter.';
  if (username.length < 3) return 'Use at least 3 characters.';
  return `Use at most ${USERNAME_MAX_LENGTH} characters.`;
}

/** Builds a starting suggestion from a display name. Never uses the email. */
export function usernameFromName(displayName: string): string {
  const base = displayName
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/^[0-9]+/, '')
    .slice(0, USERNAME_MAX_LENGTH - 4);
  return base.length >= 3 ? base : '';
}

/**
 * Turns a sign-in failure into something the person can act on.
 * Returns null when they closed the Google window themselves, which isn't an error.
 */
export function getSignInErrorMessage(error: unknown): string | null {
  const { code = '', message = '' } = (error ?? {}) as { code?: string; message?: string };

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
    case 'auth/user-cancelled':
      return null;
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in window. Allow pop-ups for this site, then try again.';
    case 'auth/network-request-failed':
      return "Couldn't reach Google. Check your connection and try again.";
    case 'auth/unauthorized-domain':
      return `Google sign-in isn't set up for ${window.location.hostname}. Open SplitShare from its main address instead.`;
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a few minutes, then try again.';
    case 'auth/operation-not-supported-in-this-environment':
    case 'auth/web-storage-unsupported':
      return "This browser can't complete Google sign-in. Open SplitShare in Chrome, Safari or another full browser.";
  }

  // The Android plugin reports a cancelled sign-in only through its message.
  if (/cancell?ed/i.test(message)) return null;

  return `Sign-in failed. Please try again.${code ? ` (${code})` : ''}`;
}

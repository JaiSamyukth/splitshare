import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LogOut } from 'lucide-react';
import { useFeedback } from '../components/Feedback';
import { Avatar, PageHeader } from '../components/ui';
import UsernameField from '../components/UsernameField';
import { currencies, DEFAULT_CURRENCY } from '../utils/currency';
import { getUsernameProblem, UsernameTakenError } from '../utils/username';

export default function Settings() {
  const { currentUser, userProfile, updateUserProfile, claimUsername, logout } = useAuth();
  const [displayName, setDisplayName] = useState(userProfile?.displayName || '');
  const [username, setUsername] = useState(userProfile?.username || '');
  const [upiId, setUpiId] = useState(userProfile?.upiId || '');
  const [currency, setCurrency] = useState(userProfile?.currency || DEFAULT_CURRENCY);
  const [isSaving, setIsSaving] = useState(false);
  const { toast } = useFeedback();

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (getUsernameProblem(username)) return;
    setIsSaving(true);
    try {
      if (username !== userProfile?.username) await claimUsername(username);
      await updateUserProfile({
        displayName,
        upiId,
        currency,
      });
      toast('Settings saved');
    } catch (error) {
      console.error('Failed to save settings', error);
      toast(error instanceof UsernameTakenError ? error.message : 'Settings were not saved. Try again.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title="Settings" />

      <form onSubmit={handleSave} className="card space-y-5 p-5 sm:p-6">
        <div className="flex items-center gap-4">
          <Avatar name={userProfile?.displayName} photoURL={userProfile?.photoURL} size="lg" />
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-slate-900">{userProfile?.displayName}</h2>
            <p className="truncate text-sm text-slate-600">@{userProfile?.username}</p>
          </div>
        </div>

        <div>
          <label htmlFor="settings-name" className="field-label">Display name</label>
          <input id="settings-name" type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="field" required />
        </div>

        <div>
          <label htmlFor="settings-username" className="field-label">Username</label>
          <UsernameField id="settings-username" value={username} onChange={setUsername} />
        </div>

        <div>
          <span className="field-label">Email</span>
          <p className="break-words text-slate-900">{currentUser?.email}</p>
          <p className="mt-1 text-sm text-slate-600">Only used to sign in. Other people can't see it.</p>
        </div>

        <div>
          <label htmlFor="settings-upi" className="field-label">UPI ID (optional)</label>
          <input id="settings-upi" type="text" value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="yourname@bank" className="field" />
          <p className="mt-1.5 text-sm text-slate-600">Friends can use this to pay you when they settle up.</p>
        </div>

        <div>
          <label htmlFor="settings-currency" className="field-label">Currency</label>
          <select id="settings-currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className="field">
            {currencies.map(c => (
              <option key={c.code} value={c.code}>{c.name} ({c.symbol})</option>
            ))}
          </select>
          <p className="mt-1.5 text-sm text-slate-600">Changes the symbol shown to you. Amounts are not converted.</p>
        </div>

        <button type="submit" disabled={isSaving} className="btn-primary w-full sm:w-auto">
          {isSaving ? 'Saving...' : 'Save changes'}
        </button>
      </form>

      <button type="button" onClick={logout} className="btn-secondary w-full sm:w-auto">
        <LogOut className="h-4 w-4" />
        Sign out
      </button>

      <p className="flex gap-4 text-sm text-slate-600">
        <Link to="/privacy" className="underline">Privacy policy</Link>
        <Link to="/termsandcondition" className="underline">Terms and conditions</Link>
      </p>
    </div>
  );
}

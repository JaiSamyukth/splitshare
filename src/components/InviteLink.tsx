import { useState } from 'react';
import { Copy, Link2, Loader2, Share2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { Group } from '../types';
import { inviteLink } from '../utils/inviteLink';
import { useFeedback } from './Feedback';

/** Lets members share a link that brings anyone into the group, with or without an account. */
export default function InviteLink({ group }: { group: Group }) {
  const { turnOnInviteLink, turnOffInviteLink } = useData();
  const { currentUser } = useAuth();
  const { confirm, toast } = useFeedback();
  const [isBusy, setIsBusy] = useState(false);

  const run = async (action: () => Promise<void>, failed: string) => {
    setIsBusy(true);
    try {
      await action();
    } catch (error) {
      console.error(failed, error);
      toast(failed, 'error');
    } finally {
      setIsBusy(false);
    }
  };

  if (!group.inviteCode) {
    return (
      <div className="mt-3">
        <button type="button" disabled={isBusy} onClick={() => run(() => turnOnInviteLink(group.id), 'The link was not created. Try again.')} className="btn-secondary w-full">
          {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />} Create invite link
        </button>
        <p className="mt-2 text-center text-sm text-slate-600">For friends who don't have an account yet.</p>
      </div>
    );
  }

  const url = inviteLink(group.inviteCode);

  const copy = () => run(async () => {
    await navigator.clipboard.writeText(url);
    toast('Link copied.');
  }, "The link couldn't be copied. Select it and copy it yourself.");

  const share = async () => {
    try {
      await navigator.share({ title: 'SplitShare', text: `Join "${group.name}" on SplitShare`, url });
    } catch (error) {
      // Closing the share sheet also lands here, and needs no message.
      if ((error as Error).name !== 'AbortError') copy();
    }
  };

  const turnOff = async () => {
    if (!await confirm({ title: 'Turn off this link?', text: 'It will stop working for anyone who has it. You can create a new one later.', confirmLabel: 'Turn off' })) return;
    await run(() => turnOffInviteLink(group.id), 'The link was not turned off. Try again.');
  };

  return (
    <div className="mt-4">
      <label htmlFor="invite-link" className="field-label">Invite link</label>
      <div className="flex gap-2">
        <input id="invite-link" readOnly value={url} onFocus={e => e.target.select()} className="field min-w-0 flex-1" />
        <button type="button" onClick={copy} aria-label="Copy link" title="Copy" className="btn-secondary shrink-0 px-4"><Copy className="h-4 w-4" /></button>
        {'share' in navigator && <button type="button" onClick={share} className="btn-primary shrink-0"><Share2 className="h-4 w-4" /> Share</button>}
      </div>
      <p className="mt-2 text-sm text-slate-600">
        Anyone with this link can join.{' '}
        {group.createdBy === currentUser?.uid && (
          <button type="button" disabled={isBusy} onClick={turnOff} className="min-h-8 font-semibold text-[var(--color-brand)] hover:underline">Turn off</button>
        )}
      </p>
    </div>
  );
}

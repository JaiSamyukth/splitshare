import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Link2Off, Loader2, RefreshCw, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { Invite } from '../types';
import { useFeedback } from '../components/Feedback';
import { EmptyState, ListSkeleton } from '../components/ui';

/** Where an invite link lands, after sign-in if the person is new. */
export default function JoinGroup() {
  const { code = '' } = useParams();
  const { groups, loading, getInvite, joinByLink } = useData();
  const { currentUser } = useAuth();
  const { toast } = useFeedback();
  const navigate = useNavigate();
  const [invite, setInvite] = useState<Invite | null | 'loading' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [isJoining, setIsJoining] = useState(false);

  useEffect(() => {
    let stale = false;
    setInvite('loading');
    getInvite(code)
      .then(found => { if (!stale) setInvite(found); })
      .catch(error => {
        console.error('Could not open the invite', error);
        if (!stale) setInvite('failed');
      });
    return () => { stale = true; };
  }, [code, attempt, getInvite]);

  if (!currentUser) return null;
  if (loading || invite === 'loading') return <div className="mx-auto max-w-lg"><ListSkeleton rows={1} /></div>;

  if (invite === 'failed') {
    return (
      <div className="mx-auto max-w-lg">
        <EmptyState icon={RefreshCw} title="The invite didn't load" text="Check your connection and try again." action={<button type="button" onClick={() => setAttempt(n => n + 1)} className="btn-primary">Try again</button>} />
      </div>
    );
  }
  if (!invite) {
    return (
      <div className="mx-auto max-w-lg">
        <EmptyState icon={Link2Off} title="This link doesn't work any more" text="It may have been turned off. Ask your friend for a new one." action={<Link to="/groups" className="btn-secondary">Go to groups</Link>} />
      </div>
    );
  }
  if (groups.some(g => g.id === invite.groupId && g.members.includes(currentUser.uid))) {
    return <Navigate to={`/groups/${invite.groupId}`} replace />;
  }

  const join = async () => {
    setIsJoining(true);
    try {
      await joinByLink(code, invite.groupId);
      // The page moves on by itself once the group appears in the user's list.
    } catch (error) {
      console.error('Could not join the group', error);
      toast('You could not join the group. Try again.', 'error');
      setIsJoining(false);
      setAttempt(n => n + 1);
    }
  };

  return (
    <div className="mx-auto max-w-lg">
      <EmptyState
        icon={Users}
        title={`Join ${invite.groupName}`}
        text="You'll see its expenses and chat, and people in it can split costs with you."
        action={
          <div className="flex gap-2">
            <button type="button" onClick={() => navigate('/groups')} className="btn-secondary">Not now</button>
            <button type="button" onClick={join} disabled={isJoining} className="btn-primary">{isJoining && <Loader2 className="h-4 w-4 animate-spin" />} Join group</button>
          </div>
        }
      />
    </div>
  );
}

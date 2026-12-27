import { useData } from '../context/DataContext';
import { Group, User } from '../types';
import { useFeedback } from './Feedback';
import UserPicker from './UserPicker';

export default function InviteMember({ group }: { group: Group }) {
  const { inviteToGroup } = useData();
  const { toast } = useFeedback();

  const invite = async (user: User) => {
    try {
      await inviteToGroup(group.id, [user.uid]);
      toast(`${user.displayName} was invited.`);
    } catch {
      toast('The invite was not sent. Try again.', 'error');
    }
  };

  return (
    <UserPicker
      onPick={invite}
      blockedReason={u =>
          group.members.includes(u.uid) ? 'Already in the group'
            : group.pendingMembers?.includes(u.uid) ? 'Already invited'
              : null}
    />
  );
}

import { useData } from '../context/DataContext';
import { Group } from '../types';
import { useFeedback } from './Feedback';
import UserPicker from './UserPicker';

export default function InviteMember({ group }: { group: Group }) {
  const { inviteToGroup } = useData();
  const { toast } = useFeedback();
  return (
    <UserPicker
      suggest
      onPick={async user => {
        await inviteToGroup(group.id, [user.uid]);
        toast(`${user.displayName} was invited.`);
      }}
      blockedReason={user =>
        group.members.includes(user.uid) ? 'In the group'
          : group.pendingMembers?.includes(user.uid) ? 'Invited'
            : null}
    />
  );
}

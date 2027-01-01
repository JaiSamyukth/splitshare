import React, { Fragment, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Crown, LogOut, Plus, Receipt, Trash2, UserMinus, X } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { groupChat, useChat } from '../context/ChatContext';
import { useBalances } from '../hooks/useBalances';
import { formatMoney } from '../utils/currency';
import { netBalances } from '../utils/balances';
import { Group } from '../types';
import AddExpenseModal from '../components/AddExpenseModal';
import ChatPanel from '../components/ChatPanel';
import ExpenseList from '../components/ExpenseList';
import { useFeedback } from '../components/Feedback';
import GroupBalances from '../components/GroupBalances';
import InviteLink from '../components/InviteLink';
import InviteMember from '../components/InviteMember';
import { Avatar, EmptyState, ListSkeleton, Segmented } from '../components/ui';

type Tab = 'expenses' | 'chat' | 'members';

export default function GroupDetail() {
  const { groupId } = useParams();
  const { groups, groupLedgers, loading } = useData();
  const { currentUser, userProfile } = useAuth();
  const { isUnread } = useChat();
  const balances = useBalances();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);

  if (!currentUser) return null;
  if (loading) return <div className="mx-auto max-w-2xl"><ListSkeleton /></div>;

  const group = groups.find(g => g.id === groupId && g.members.includes(currentUser.uid));
  if (!group) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center">
        <p className="text-slate-600">This group isn't available. It may have been deleted, or you may no longer be in it.</p>
        <Link to="/groups" className="btn-secondary mt-4">Back to groups</Link>
      </div>
    );
  }

  const tab = (params.get('tab') || 'expenses') as Tab;
  const expenses = [...(groupLedgers[group.id] || [])].sort((a, b) => b.date?.toMillis() - a.date?.toMillis());
  const cents = balances.filter(b => b.groupId === group.id).reduce((sum, b) => sum + b.cents, 0);
  const amount = formatMoney(cents / 100, userProfile?.currency);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center gap-2">
        <Link to="/groups" aria-label="Back to groups" className="icon-btn -ml-2"><ArrowLeft className="h-5 w-5" /></Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-bold tracking-tight text-slate-900">{group.name}</h1>
          <p className="text-sm text-slate-600">{cents > 0 ? `You are owed ${amount}` : cents < 0 ? `You owe ${amount}` : 'You are settled up'}</p>
        </div>
        <button type="button" onClick={() => setAdding(true)} className="btn-primary shrink-0"><Plus className="h-4 w-4" /> Expense</button>
      </div>

      <Segmented<Tab>
        label="Group sections"
        value={tab}
        onChange={key => setParams({ tab: key }, { replace: true })}
        options={[
          { key: 'expenses', label: 'Expenses' },
          { key: 'chat', label: 'Chat', unread: tab !== 'chat' && isUnread(group.id) },
          { key: 'members', label: 'Members' },
        ]}
      />

      {tab === 'chat' ? (
        <Fragment key={group.id}><ChatPanel chat={groupChat(group.id)} expenses={expenses} /></Fragment>
      ) : tab === 'members' ? (
        <Fragment key={group.id}><Members group={group} /></Fragment>
      ) : (
        <>
          <GroupBalances groupId={group.id} />
          {expenses.length > 0
            ? <ExpenseList expenses={expenses} />
            : <EmptyState icon={Receipt} title="No expenses yet" text="Add the first one and everyone in the group will see it." />}
        </>
      )}

      {adding && <AddExpenseModal defaultGroupId={group.id} onClose={() => setAdding(false)} />}
    </div>
  );
}

function Members({ group }: { group: Group }) {
  const { users, groupLedgers, renameGroup, removeGroupMember, transferGroup, deleteGroup } = useData();
  const { currentUser, userProfile } = useAuth();
  const { confirm, toast } = useFeedback();
  const navigate = useNavigate();
  const [name, setName] = useState(group.name);

  const me = currentUser!.uid;
  const isOwner = group.createdBy === me;
  const nets = netBalances(groupLedgers[group.id] || []);
  const nameOf = (uid: string) => users[uid]?.displayName || 'this person';

  const attempt = async (action: () => Promise<void>, failed: string) => {
    try {
      await action();
      return true;
    } catch {
      toast(failed, 'error');
      return false;
    }
  };

  const unsettled = (uid: string) => {
    const cents = nets[uid] || 0;
    if (cents === 0) return '';
    const who = uid === me ? 'You still' : `${nameOf(uid)} still`;
    const verb = cents < 0 ? (uid === me ? 'owe' : 'owes') : (uid === me ? 'are owed' : 'is owed');
    return ` ${who} ${verb} ${formatMoney(cents / 100, userProfile?.currency)} here.`;
  };

  const rename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await attempt(() => renameGroup(group.id, name.trim()), 'The name was not saved. Try again.')) toast('Group renamed.');
  };

  const leave = async () => {
    if (!await confirm({ title: `Leave ${group.name}?`, text: `${group.inviteCode ? '' : 'You will need a new invite to come back.'}${unsettled(me)}`, confirmLabel: 'Leave' })) return;
    if (await attempt(() => removeGroupMember(group.id, me), 'You could not leave the group. Try again.')) navigate('/groups');
  };

  const remove = async (uid: string) => {
    if (!await confirm({ title: `Remove ${nameOf(uid)}?`, text: `They will lose access to this group and its chat.${group.inviteCode ? ' The invite link will be turned off too.' : ''}${unsettled(uid)}`, confirmLabel: 'Remove' })) return;
    await attempt(() => removeGroupMember(group.id, uid), 'That member was not removed. Try again.');
  };

  const makeOwner = async (uid: string) => {
    if (!await confirm({ title: `Make ${nameOf(uid)} the owner?`, text: 'You will no longer be able to remove members or delete the group.', confirmLabel: 'Make owner' })) return;
    await attempt(() => transferGroup(group.id, uid), 'The owner was not changed. Try again.');
  };

  const destroy = async () => {
    const open = Object.values(nets).some(cents => cents !== 0) ? ' Some balances here are not settled yet.' : '';
    if (!await confirm({ title: `Delete ${group.name}?`, text: `This deletes the group for everyone and can't be undone.${open}`, confirmLabel: 'Delete' })) return;
    if (await attempt(() => deleteGroup(group.id), 'The group was not deleted. Try again.')) navigate('/groups');
  };

  return (
    <div className="card space-y-6 p-5">
      <form onSubmit={rename}>
        <label htmlFor="group-name" className="field-label">Group name</label>
        <div className="flex gap-2">
          <input id="group-name" value={name} onChange={e => setName(e.target.value)} maxLength={99} className="field min-w-0 flex-1" />
          <button type="submit" disabled={!name.trim() || name.trim() === group.name} className="btn-secondary">Save</button>
        </div>
      </form>

      <div>
        <h2 className="section-title mb-2">Invite someone</h2>
        <InviteMember group={group} />
        <InviteLink group={group} />
      </div>

      <div>
        <h2 className="section-title mb-2">Members</h2>
        <ul className="space-y-1">
          {group.members.map(uid => (
            <li key={uid} className="flex min-h-14 items-center gap-3">
              <Avatar name={users[uid]?.displayName} photoURL={users[uid]?.photoURL} />
              <span className="min-w-0 flex-1">
                {uid === me
                  ? <span className="block truncate font-medium text-slate-900">You</span>
                  : <Link to={`/people/${uid}`} className="block truncate font-medium text-slate-900 hover:underline">{users[uid]?.displayName || 'Unknown'}</Link>}
                {uid === group.createdBy && <span className="text-sm text-slate-600">Owner</span>}
              </span>
              {isOwner && uid !== me && (
                <>
                  <button type="button" onClick={() => makeOwner(uid)} aria-label={`Make ${nameOf(uid)} the owner`} title="Make owner" className="icon-btn"><Crown className="h-4 w-4" /></button>
                  <button type="button" onClick={() => remove(uid)} aria-label={`Remove ${nameOf(uid)}`} title="Remove" className="icon-btn"><UserMinus className="h-4 w-4" /></button>
                </>
              )}
            </li>
          ))}
          {group.pendingMembers?.map(uid => (
            <li key={uid} className="flex min-h-14 items-center gap-3">
              <Avatar name={users[uid]?.displayName} photoURL={users[uid]?.photoURL} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-slate-900">{users[uid]?.displayName || 'Unknown'}</span>
                <span className="text-sm text-slate-600">Invited</span>
              </span>
              <button type="button" onClick={() => attempt(() => removeGroupMember(group.id, uid), 'The invite was not cancelled. Try again.')} aria-label={`Cancel the invite for ${nameOf(uid)}`} title="Cancel invite" className="icon-btn"><X className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      </div>

      <div className="border-t border-slate-200 pt-5">
        {isOwner ? (
          <>
            <button type="button" onClick={destroy} className="btn-danger w-full"><Trash2 className="h-4 w-4" /> Delete group</button>
            {group.members.length > 1 && <p className="mt-2 text-center text-sm text-slate-600">To leave instead, make someone else the owner first.</p>}
          </>
        ) : (
          <button type="button" onClick={leave} className="btn-secondary w-full"><LogOut className="h-4 w-4" /> Leave group</button>
        )}
      </div>
    </div>
  );
}

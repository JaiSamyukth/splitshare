import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { FolderPlus, Users, X, Loader2, ChevronRight, Plus } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useChat } from '../context/ChatContext';
import { EmptyState, ListSkeleton, PageHeader, UnreadDot } from '../components/ui';
import UserPicker from '../components/UserPicker';
import { fromCents, netBalances } from '../utils/balances';
import { formatMoney } from '../utils/currency';

export default function Groups() {
  const { groups, users, createGroup, acceptGroupInvite, rejectGroupInvite, expenses, loading } = useData();
  const { currentUser, userProfile } = useAuth();
  
  const navigate = useNavigate();
  const { isUnread } = useChat();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  
  const [createAddedUsers, setCreateAddedUsers] = useState<any[]>([]);

  if (!currentUser) return null;

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!name || isSubmitting) return;

    setIsSubmitting(true);
    try {
      await createGroup(name, createAddedUsers.map(u => u.uid));
      setSuccess('Group created successfully!');
      setName('');
      setCreateAddedUsers([]);
    } catch (err: any) {
      setError(err.message || 'Failed to create group.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const getGroupBalance = (groupId: string) =>
    fromCents(netBalances(expenses.filter(e => e.groupId === groupId))[currentUser.uid] || 0);

  const pendingGroups = groups.filter(g => g.pendingMembers?.includes(currentUser.uid));
  const activeGroups = groups.filter(g => g.members.includes(currentUser.uid));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Groups"
        action={!isCreating && activeGroups.length > 0 && (
          <button type="button" onClick={() => setIsCreating(true)} className="btn-primary">
            <Plus className="h-4 w-4" />
            New group
          </button>
        )}
      />

      {/* Group Invitations */}
      {pendingGroups.length > 0 && (
        <div className="card p-4">
          <h3 className="text-sm font-bold text-[#1a2d2a] mb-3">Invitations ({pendingGroups.length})</h3>
          <ul className="space-y-2">
            {pendingGroups.map((group) => {
              const creator = users[group.createdBy];
              return (
                <li key={group.id} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600 shadow-sm border border-slate-200">
                      <Users className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-semibold text-[#1a2d2a]">{group.name}</p>
                      <p className="text-xs text-[#6e8581]">Invited by {creator?.displayName || 'Unknown'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button onClick={() => acceptGroupInvite(group.id)} className="btn-primary px-4">Join</button>
                    <button onClick={() => rejectGroupInvite(group.id)} className="btn-secondary px-4">Decline</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Create Group Form (Inline) */}
      <AnimatePresence>
        {isCreating && (
          <motion.div
            initial={{ opacity: 0, height: 0, scale: 0.95 }}
            animate={{ opacity: 1, height: 'auto', scale: 1 }}
            exit={{ opacity: 0, height: 0, scale: 0.95 }}
            className="overflow-hidden"
          >
            <div className="card p-5">
              <div className="flex justify-between items-center mb-3">
                <h2 className="section-title">New group</h2>
                <button type="button" aria-label="Close" onClick={() => setIsCreating(false)} className="icon-btn"><X className="h-4 w-4" /></button>
              </div>
              <form onSubmit={handleCreateGroup} className="space-y-4">
                <div>
                  <input
                    type="text"
                    placeholder="Group name, like Goa trip"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={isSubmitting}
                    aria-label="Group name"
                    className="field"
                    required
                  />
                </div>
                <div>
                  <div className="mb-3">
                    <UserPicker
                      suggest
                      disabled={isSubmitting}
                      onPick={(user) => setCreateAddedUsers(prev => [...prev, user])}
                      blockedReason={(user) => createAddedUsers.some(u => u.uid === user.uid) ? 'Added' : null}
                    />
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {createAddedUsers.map(u => (
                      <div key={u.uid} className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-white">
                         <div className="flex items-center gap-3">
                           <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-600 overflow-hidden shrink-0">
                             {u.photoURL ? <img src={u.photoURL} referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : u.displayName?.[0]?.toUpperCase()}
                           </div>
                           <span className="text-sm font-medium text-slate-700">{u.displayName} <span className="font-normal text-slate-500">@{u.username}</span></span>
                         </div>
                         <button type="button" onClick={() => setCreateAddedUsers(prev => prev.filter(x => x.uid !== u.uid))} aria-label={`Remove ${u.displayName}`} className="icon-btn"><X className="h-4 w-4" /></button>
                      </div>
                    ))}
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-primary w-full"
                >
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderPlus className="h-4 w-4" />}
                  Create group
                </button>
              </form>
              {error && <p className="mt-3 text-xs text-rose-600 font-medium px-1">{error}</p>}
              {success && <p className="mt-3 text-xs text-emerald-600 font-medium px-1">{success}</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>


      {/* Groups List */}
      {loading ? (
        <ListSkeleton />
      ) : activeGroups.length === 0 ? (
        !isCreating && (
          <EmptyState
            icon={Users}
            title="Create your first group"
            text="Use a group for anything you share costs on, like a trip or a flat."
            action={<button type="button" onClick={() => setIsCreating(true)} className="btn-primary">New group</button>}
          />
        )
      ) : (
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {activeGroups.map(group => {
            const balance = getGroupBalance(group.id);
            const isSettled = Math.abs(balance) < 0.01;
            return (
              <li key={group.id}>
                <button
                  type="button"
                  onClick={() => navigate(`/groups/${group.id}`)}
                  className="card flex h-full w-full items-center gap-3 p-4 text-left transition-colors hover:border-[var(--color-brand)]"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--color-brand)] text-lg font-bold text-white">
                    {group.name[0]?.toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-slate-900">{group.name} {isUnread(group.id) && <UnreadDot />}</span>
                    <span className="block text-sm text-slate-600">{group.members.length} {group.members.length === 1 ? 'member' : 'members'}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-xs text-slate-600">{isSettled ? 'Settled up' : balance > 0 ? 'You are owed' : 'You owe'}</span>
                    {!isSettled && (
                      <span className={`block font-semibold ${balance > 0 ? 'text-positive' : 'text-negative'}`}>{formatMoney(balance, userProfile?.currency)}</span>
                    )}
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

    </div>
  );
}

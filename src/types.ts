export interface User {
  uid: string;
  displayName: string;
  /** Lowercase, without the @. Missing until they first sign in after usernames were added. */
  username?: string;
  photoURL?: string;
  createdAt: any;
  currency?: string;
  language?: string;
  upiId?: string;
}

export interface Group {
  id: string;
  name: string;
  members: string[];
  pendingMembers?: string[];
  createdBy: string;
  createdAt: any;
  /** Set while the group's invite link is on. Anyone with the link can join. */
  inviteCode?: string;
}

/** What someone with an invite link can see before they join. */
export interface Invite {
  groupId: string;
  groupName: string;
}

export interface Expense {
  id: string;
  description: string;
  amount: number;
  date: any;
  creatorId: string;
  payerId: string;
  groupId?: string;
  participants: string[];
  splits: Record<string, { paid: number; owed: number }>;
  createdAt: any;
  type: 'expense' | 'settlement';
  category?: string;
  paymentMethod?: string;
  notes?: string;
  receiptUrl?: string;
  splitType?: 'equal' | 'exact' | 'percentage' | 'shares';
}

export interface Message {
  id: string;
  senderId: string;
  text: string;
  createdAt: any;
}

export interface ChatRef {
  kind: 'group' | 'direct';
  id: string;
}

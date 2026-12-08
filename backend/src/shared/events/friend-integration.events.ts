export const FRIEND_INTEGRATION_EVENTS = {
  REQUEST_SENT: 'friends.request.sent',
  REQUEST_ACCEPTED: 'friends.request.accepted',
  REMOVED: 'friends.removed',
} as const;

export interface FriendRequestSentEvent {
  friendshipId: string;
  requesterId: string;
  recipientId: string;
  requester: {
    id: string;
    username: string;
    displayName: string;
    role: 'user' | 'admin';
  };
  createdAt: string;
}

export interface FriendRequestAcceptedEvent {
  friendshipId: string;
  requesterId: string;
  recipientId: string;
  requester: {
    id: string;
    username: string;
    displayName: string;
    role: 'user' | 'admin';
    lastSeenAt: string | null;
  };
  recipient: {
    id: string;
    username: string;
    displayName: string;
    role: 'user' | 'admin';
    lastSeenAt: string | null;
  };
  acceptedAt: string;
}

export interface FriendRemovedEvent {
  friendshipId: string;
  userIdA: string;
  userIdB: string;
  removedByUserId: string;
}

export type FriendshipStatus = 'pending' | 'accepted' | 'rejected';

export type RelationshipStatus =
  | 'none'
  | 'pending_sent'
  | 'pending_received'
  | 'friends';

export interface FriendshipEntity {
  id: string;
  requesterId: string;
  recipientId: string;
  pairKey: string;
  status: FriendshipStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserSearchResult {
  id: string;
  username: string;
  displayName: string;
  role: 'user' | 'admin';
  relationshipStatus: RelationshipStatus;
  friendshipId: string | null;
}

export interface FriendProfile {
  friendshipId: string;
  userId: string;
  username: string;
  displayName: string;
  role: 'user' | 'admin';
  isOnline: boolean;
  lastSeenAt: string | null;
}

export interface FriendRequestView {
  friendshipId: string;
  userId: string;
  username: string;
  displayName: string;
  role: 'user' | 'admin';
  createdAt: string;
}

export interface FriendsOverview {
  friends: FriendProfile[];
  incomingRequests: FriendRequestView[];
  outgoingRequests: FriendRequestView[];
}

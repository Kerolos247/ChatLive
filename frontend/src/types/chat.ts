export type UserRole = 'user' | 'admin';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  lastSeenAt: string | null;
  createdAt: string;
}

export type RelationshipStatus =
  | 'none'
  | 'pending_sent'
  | 'pending_received'
  | 'friends';

export interface UserSearchResult {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  relationshipStatus: RelationshipStatus;
  friendshipId: string | null;
}

export interface FriendProfile {
  friendshipId: string;
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
  isOnline: boolean;
  lastSeenAt: string | null;
}

export interface FriendRequestView {
  friendshipId: string;
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
}

export interface FriendsOverview {
  friends: FriendProfile[];
  incomingRequests: FriendRequestView[];
  outgoingRequests: FriendRequestView[];
}

export type MessageType = 'text' | 'system';

export interface ChatMessage {
  id: string;
  seq: number;
  roomId: string;
  sender: string;
  content: string;
  type: MessageType;
  isAdmin?: boolean;
  createdAt: string;
}

export type RoomType = 'dm' | 'group';

export interface RoomMemberProfile {
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
  isGroupAdmin: boolean;
  isOnline: boolean;
  lastSeenAt: string | null;
}

export interface ChatRoomView {
  id: string;
  roomId: string;
  type: RoomType;
  name: string;
  createdBy: string;
  members: string[];
  admins: string[];
  memberProfiles: RoomMemberProfile[];
  createdAt: string;
}

export interface RoomModerationState {
  roomId: string;
  mutedUserIds: string[];
}

export interface StatsSnapshot {
  messagesPerMinute: number;
  largestRoom: {
    name: string;
    userCount: number;
    messageCount: number;
  };
  mostActiveUser: {
    username: string;
    messageCount: number;
  };
  connectedUsersCount: number;
  totalMessagesRecorded: number;
  roomBreakdown: Array<{
    roomId: string;
    onlineUsers: number;
    totalMessages: number;
  }>;
  timestamp: string;
}

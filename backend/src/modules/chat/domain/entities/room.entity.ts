export type RoomType = 'dm' | 'group';

export interface RoomEntity {
  id: string;
  roomId: string;
  type: RoomType;
  name: string;
  createdBy: string;
  members: string[];
  admins: string[];
  createdAt: Date;
}

export interface CreateRoomInput {
  roomId: string;
  type: RoomType;
  name: string;
  createdBy: string;
  members: string[];
  admins: string[];
}

export interface RoomMemberProfile {
  userId: string;
  username: string;
  displayName: string;
  role: 'user' | 'admin';
  isGroupAdmin: boolean;
  isOnline: boolean;
  lastSeenAt: string | null;
}

export interface RoomView {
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

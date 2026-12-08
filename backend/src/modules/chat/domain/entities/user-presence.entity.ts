export interface AuthenticatedSocketUser {
  socketId: string;
  userId: string;
  username: string;
  displayName: string;
  role: 'user' | 'admin';
  currentRoom: string | null;
}

export interface RemoveSocketResult {
  user: AuthenticatedSocketUser;
  wentOffline: boolean;
}

export interface RoomModerationState {
  roomId: string;
  mutedUserIds: string[];
}

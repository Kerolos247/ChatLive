import {
  AuthenticatedSocketUser,
  RemoveSocketResult,
  RoomModerationState,
} from '../entities/user-presence.entity';

export const PRESENCE_STORE = Symbol('PRESENCE_STORE');

export interface IPresenceStore {
  registerSocket(
    socketId: string,
    user: Omit<AuthenticatedSocketUser, 'socketId' | 'currentRoom'>,
  ): { user: AuthenticatedSocketUser; isFirstSocket: boolean };
  removeSocket(socketId: string): RemoveSocketResult | null;
  getBySocketId(socketId: string): AuthenticatedSocketUser | null;
  getSocketsByUserId(userId: string): string[];
  isUserOnline(userId: string): boolean;
  getOnlineUserIds(): Set<string>;
  setUserRoom(
    socketId: string,
    roomId: string | null,
  ): AuthenticatedSocketUser | null;

  // Per-room mute moderation (keyed by userId)
  muteUser(roomId: string, userId: string): void;
  unmuteUser(roomId: string, userId: string): void;
  isUserMuted(roomId: string, userId: string): boolean;
  getRoomModerationState(roomId: string): RoomModerationState;
}

import { Injectable } from '@nestjs/common';
import {
  AuthenticatedSocketUser,
  RemoveSocketResult,
  RoomModerationState,
} from '../../domain/entities/user-presence.entity';
import { IPresenceStore } from '../../domain/repositories/presence.store.interface';

@Injectable()
export class InMemoryPresenceStore implements IPresenceStore {
  private readonly userBySocketId = new Map<string, AuthenticatedSocketUser>();
  private readonly socketsByUserId = new Map<string, Set<string>>();
  private readonly mutedByRoom = new Map<string, Set<string>>();

  public registerSocket(
    socketId: string,
    user: Omit<AuthenticatedSocketUser, 'socketId' | 'currentRoom'>,
  ): { user: AuthenticatedSocketUser; isFirstSocket: boolean } {
    const existingSet = this.socketsByUserId.get(user.userId);
    const isFirstSocket = !existingSet || existingSet.size === 0;

    const socketSet = existingSet ?? new Set<string>();
    socketSet.add(socketId);
    this.socketsByUserId.set(user.userId, socketSet);

    const record: AuthenticatedSocketUser = {
      ...user,
      socketId,
      currentRoom: null,
    };
    this.userBySocketId.set(socketId, record);

    return { user: record, isFirstSocket };
  }

  public removeSocket(socketId: string): RemoveSocketResult | null {
    const existing = this.userBySocketId.get(socketId);
    if (!existing) return null;

    this.userBySocketId.delete(socketId);

    const socketSet = this.socketsByUserId.get(existing.userId);
    let wentOffline = true;
    if (socketSet) {
      socketSet.delete(socketId);
      if (socketSet.size === 0) {
        this.socketsByUserId.delete(existing.userId);
        wentOffline = true;
      } else {
        wentOffline = false;
      }
    }

    return { user: existing, wentOffline };
  }

  public getBySocketId(socketId: string): AuthenticatedSocketUser | null {
    return this.userBySocketId.get(socketId) ?? null;
  }

  public getSocketsByUserId(userId: string): string[] {
    return Array.from(this.socketsByUserId.get(userId) ?? []);
  }

  public isUserOnline(userId: string): boolean {
    const set = this.socketsByUserId.get(userId);
    return Boolean(set && set.size > 0);
  }

  public getOnlineUserIds(): Set<string> {
    return new Set<string>(this.socketsByUserId.keys());
  }

  public setUserRoom(
    socketId: string,
    roomId: string | null,
  ): AuthenticatedSocketUser | null {
    const existing = this.userBySocketId.get(socketId);
    if (!existing) return null;
    existing.currentRoom = roomId;
    return existing;
  }

  public muteUser(roomId: string, userId: string): void {
    const set = this.mutedByRoom.get(roomId) ?? new Set<string>();
    set.add(userId);
    this.mutedByRoom.set(roomId, set);
  }

  public unmuteUser(roomId: string, userId: string): void {
    const set = this.mutedByRoom.get(roomId);
    if (set) {
      set.delete(userId);
    }
  }

  public isUserMuted(roomId: string, userId: string): boolean {
    const set = this.mutedByRoom.get(roomId);
    return set ? set.has(userId) : false;
  }

  public getRoomModerationState(roomId: string): RoomModerationState {
    return {
      roomId,
      mutedUserIds: Array.from(this.mutedByRoom.get(roomId) ?? []),
    };
  }
}

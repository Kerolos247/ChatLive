import { Injectable } from '@nestjs/common';
import {
  LargestRoomMetric,
  MostActiveUserMetric,
  RoomBreakdownItem,
  StatsSnapshotEntity,
} from '../../domain/entities/stats-snapshot.entity';
import { IStatsStore } from '../../domain/repositories/stats-store.interface';

const ONE_MINUTE_MS = 60_000;

@Injectable()
export class InMemoryStatsStore implements IStatsStore {
  // Timestamps of all messages sent in the rolling 60-second window
  private messageTimestamps: number[] = [];

  // Connected socketIds -> username
  private readonly connectedSockets = new Map<string, string>();

  // roomId -> Set of connected socketIds currently in that room
  private readonly roomSockets = new Map<string, Set<string>>();

  // roomId -> total message count observed
  private readonly roomMessageCounts = new Map<string, number>();

  // roomId -> human-readable display label (group name or anonymized DM label)
  private readonly roomLabels = new Map<string, string>();

  // username -> total user message count (excludes 'System')
  private readonly userMessageCounts = new Map<string, number>();

  private dmCounter = 0;
  private totalMessagesRecorded = 0;

  public recordMessage(
    roomId: string,
    sender: string,
    type: 'text' | 'system',
    timestamp: number,
  ): void {
    this.ensureRoomTracked(roomId);
    this.messageTimestamps.push(timestamp);
    this.totalMessagesRecorded += 1;

    this.roomMessageCounts.set(
      roomId,
      (this.roomMessageCounts.get(roomId) ?? 0) + 1,
    );

    if (type === 'text' && sender && sender !== 'System') {
      this.userMessageCounts.set(
        sender,
        (this.userMessageCounts.get(sender) ?? 0) + 1,
      );
    }
  }

  public recordUserConnected(socketId: string, username: string): void {
    this.connectedSockets.set(socketId, username);
  }

  public recordUserDisconnected(socketId: string): void {
    this.connectedSockets.delete(socketId);
    for (const sockets of this.roomSockets.values()) {
      sockets.delete(socketId);
    }
  }

  public recordRoomJoined(
    socketId: string,
    roomId: string,
    roomName?: string,
  ): void {
    this.ensureRoomTracked(roomId, roomName);
    for (const [existingRoom, sockets] of this.roomSockets.entries()) {
      if (existingRoom !== roomId) {
        sockets.delete(socketId);
      }
    }
    this.roomSockets.get(roomId)!.add(socketId);
  }

  public recordRoomLeft(socketId: string, roomId: string): void {
    const sockets = this.roomSockets.get(roomId);
    if (sockets) {
      sockets.delete(socketId);
    }
  }

  public recordRoomCreated(roomId: string, name?: string): void {
    this.ensureRoomTracked(roomId, name);
  }

  public getSnapshot(now = Date.now()): StatsSnapshotEntity {
    const cutoff = now - ONE_MINUTE_MS;
    this.messageTimestamps = this.messageTimestamps.filter(
      (ts) => ts >= cutoff,
    );

    const roomBreakdown: RoomBreakdownItem[] = Array.from(
      this.roomSockets.keys(),
    )
      .map((roomId) => ({
        roomId: this.getDisplayLabel(roomId),
        onlineUsers: this.roomSockets.get(roomId)?.size ?? 0,
        totalMessages: this.roomMessageCounts.get(roomId) ?? 0,
      }))
      .sort((a, b) => {
        if (b.onlineUsers !== a.onlineUsers) {
          return b.onlineUsers - a.onlineUsers;
        }
        if (b.totalMessages !== a.totalMessages) {
          return b.totalMessages - a.totalMessages;
        }
        return a.roomId.localeCompare(b.roomId);
      });

    let largestRoom: LargestRoomMetric = {
      name: 'None yet',
      userCount: 0,
      messageCount: 0,
    };

    if (roomBreakdown.length > 0) {
      const top = roomBreakdown[0];
      largestRoom = {
        name: top.roomId,
        userCount: top.onlineUsers,
        messageCount: top.totalMessages,
      };
    }

    let mostActiveUser: MostActiveUserMetric = {
      username: 'None yet',
      messageCount: 0,
    };

    for (const [username, count] of this.userMessageCounts.entries()) {
      if (count > mostActiveUser.messageCount) {
        mostActiveUser = { username, messageCount: count };
      }
    }

    return {
      messagesPerMinute: this.messageTimestamps.length,
      largestRoom,
      mostActiveUser,
      connectedUsersCount: this.connectedSockets.size,
      totalMessagesRecorded: this.totalMessagesRecorded,
      roomBreakdown,
      timestamp: new Date(now).toISOString(),
    };
  }

  private ensureRoomTracked(roomId: string, name?: string): void {
    if (!this.roomSockets.has(roomId)) {
      this.roomSockets.set(roomId, new Set<string>());
    }
    if (!this.roomMessageCounts.has(roomId)) {
      this.roomMessageCounts.set(roomId, 0);
    }
    if (name && name.trim().length > 0) {
      this.roomLabels.set(roomId, name.trim());
    } else if (!this.roomLabels.has(roomId)) {
      if (roomId.startsWith('dm:')) {
        this.dmCounter += 1;
        this.roomLabels.set(roomId, `Private DM #${this.dmCounter}`);
      } else {
        this.roomLabels.set(roomId, roomId);
      }
    }
  }

  private getDisplayLabel(roomId: string): string {
    return this.roomLabels.get(roomId) ?? roomId;
  }
}

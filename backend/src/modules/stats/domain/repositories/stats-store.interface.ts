import { StatsSnapshotEntity } from '../entities/stats-snapshot.entity';

export const STATS_STORE = Symbol('STATS_STORE');

export interface IStatsStore {
  recordMessage(
    roomId: string,
    sender: string,
    type: 'text' | 'system',
    timestamp: number,
  ): void;
  recordUserConnected(socketId: string, username: string): void;
  recordUserDisconnected(socketId: string): void;
  recordRoomJoined(socketId: string, roomId: string, roomName?: string): void;
  recordRoomLeft(socketId: string, roomId: string): void;
  recordRoomCreated(roomId: string, name?: string): void;
  getSnapshot(now?: number): StatsSnapshotEntity;
}

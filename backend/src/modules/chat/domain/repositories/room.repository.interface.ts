import { CreateRoomInput, RoomEntity } from '../entities/room.entity';

export const ROOM_REPOSITORY = Symbol('ROOM_REPOSITORY');

export interface IRoomRepository {
  findByRoomId(roomId: string): Promise<RoomEntity | null>;
  findUserRooms(userId: string): Promise<RoomEntity[]>;
  create(input: CreateRoomInput): Promise<RoomEntity>;
  isMember(roomId: string, userId: string): Promise<boolean>;
  addMembers(roomId: string, memberIds: string[]): Promise<RoomEntity | null>;
  removeMember(roomId: string, memberId: string): Promise<RoomEntity | null>;
}

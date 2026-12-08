import { CreateMessageInput, MessageEntity } from '../entities/message.entity';

export const MESSAGE_REPOSITORY = Symbol('MESSAGE_REPOSITORY');

export interface IMessageRepository {
  create(input: CreateMessageInput): Promise<MessageEntity>;
  findRecentByRoom(roomId: string, limit?: number): Promise<MessageEntity[]>;
  findAfterSeq(roomId: string, lastSeq: number): Promise<MessageEntity[]>;
  getLatestSeq(roomId: string): Promise<number>;
  countByRoom(roomId: string): Promise<number>;
}

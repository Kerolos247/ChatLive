import { Inject, Injectable } from '@nestjs/common';
import { MessageEntity } from '../../domain/entities/message.entity';
import {
  IMessageRepository,
  MESSAGE_REPOSITORY,
} from '../../domain/repositories/message.repository.interface';

export interface SyncMessagesResult {
  roomId: string;
  messages: MessageEntity[];
  latestSeq: number;
}

@Injectable()
export class MessageSyncService {
  constructor(
    @Inject(MESSAGE_REPOSITORY)
    private readonly messageRepository: IMessageRepository,
  ) {}

  public async getMissedMessages(
    roomId: string,
    lastSeq: number,
  ): Promise<SyncMessagesResult> {
    const safeLastSeq = Number.isFinite(lastSeq) && lastSeq >= 0 ? lastSeq : 0;
    const messages = await this.messageRepository.findAfterSeq(
      roomId,
      safeLastSeq,
    );
    const latestSeq =
      messages.length > 0
        ? messages[messages.length - 1].seq
        : await this.messageRepository.getLatestSeq(roomId);

    return {
      roomId,
      messages,
      latestSeq,
    };
  }
}

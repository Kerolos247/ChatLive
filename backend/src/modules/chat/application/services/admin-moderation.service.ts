import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  CHAT_INTEGRATION_EVENTS,
  ChatMessageSentEvent,
} from '../../../../shared/events/chat-integration.events';
import {
  IUserRepository,
  USER_REPOSITORY,
} from '../../../auth/domain/repositories/user.repository.interface';
import { MessageEntity } from '../../domain/entities/message.entity';
import { RoomModerationState } from '../../domain/entities/user-presence.entity';
import {
  IMessageRepository,
  MESSAGE_REPOSITORY,
} from '../../domain/repositories/message.repository.interface';
import {
  IPresenceStore,
  PRESENCE_STORE,
} from '../../domain/repositories/presence.store.interface';
import {
  IRoomRepository,
  ROOM_REPOSITORY,
} from '../../domain/repositories/room.repository.interface';

export interface MuteUserResult {
  targetUserId: string;
  systemMessage: MessageEntity;
  moderationState: RoomModerationState;
  isMuted: boolean;
}

@Injectable()
export class AdminModerationService {
  constructor(
    @Inject(PRESENCE_STORE)
    private readonly presenceStore: IPresenceStore,
    @Inject(MESSAGE_REPOSITORY)
    private readonly messageRepository: IMessageRepository,
    @Inject(ROOM_REPOSITORY)
    private readonly roomRepository: IRoomRepository,
    @Inject(USER_REPOSITORY)
    private readonly userRepository: IUserRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  public async muteUser(
    actorSocketId: string,
    roomId: string,
    targetUserId: string,
  ): Promise<MuteUserResult> {
    const actor = await this.assertGroupAdmin(actorSocketId, roomId);
    if (actor.userId === targetUserId) {
      throw new Error('Group admin cannot mute themselves.');
    }

    const target = await this.userRepository.findById(targetUserId);
    this.presenceStore.muteUser(roomId, targetUserId);

    const systemMessage = await this.persistSystemMessage(
      roomId,
      `${target?.displayName ?? 'User'} was muted by ${actor.displayName}.`,
    );

    return {
      targetUserId,
      systemMessage,
      moderationState: this.presenceStore.getRoomModerationState(roomId),
      isMuted: true,
    };
  }

  public async unmuteUser(
    actorSocketId: string,
    roomId: string,
    targetUserId: string,
  ): Promise<MuteUserResult> {
    const actor = await this.assertGroupAdmin(actorSocketId, roomId);
    const target = await this.userRepository.findById(targetUserId);
    this.presenceStore.unmuteUser(roomId, targetUserId);

    const systemMessage = await this.persistSystemMessage(
      roomId,
      `${target?.displayName ?? 'User'} was unmuted by ${actor.displayName}.`,
    );

    return {
      targetUserId,
      systemMessage,
      moderationState: this.presenceStore.getRoomModerationState(roomId),
      isMuted: false,
    };
  }

  public isUserMuted(roomId: string, userId: string): boolean {
    return this.presenceStore.isUserMuted(roomId, userId);
  }

  private async assertGroupAdmin(socketId: string, roomId: string) {
    const actor = this.presenceStore.getBySocketId(socketId);
    if (!actor) {
      throw new Error('Unauthorized: Session not found.');
    }
    const room = await this.roomRepository.findByRoomId(roomId);
    if (!room || room.type !== 'group') {
      throw new Error('Moderation is only available in private group chats.');
    }
    if (!room.admins.includes(actor.userId) && actor.role !== 'admin') {
      throw new Error('Forbidden: Group admin privileges required.');
    }
    return actor;
  }

  private async persistSystemMessage(
    roomId: string,
    content: string,
  ): Promise<MessageEntity> {
    const message = await this.messageRepository.create({
      roomId,
      sender: 'System',
      content,
      type: 'system',
    });

    const event: ChatMessageSentEvent = {
      messageId: message.id,
      seq: message.seq,
      roomId: message.roomId,
      sender: message.sender,
      type: message.type,
      timestamp: message.createdAt.getTime(),
    };
    this.eventEmitter.emit(CHAT_INTEGRATION_EVENTS.MESSAGE_SENT, event);

    return message;
  }
}

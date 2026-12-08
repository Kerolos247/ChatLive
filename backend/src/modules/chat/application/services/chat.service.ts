import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'crypto';
import {
  CHAT_INTEGRATION_EVENTS,
  ChatMessageSentEvent,
  ChatRoomCreatedEvent,
  ChatRoomJoinedEvent,
  ChatRoomLeftEvent,
  ChatUserConnectedEvent,
  ChatUserDisconnectedEvent,
} from '../../../../shared/events/chat-integration.events';
import {
  IUserRepository,
  USER_REPOSITORY,
} from '../../../auth/domain/repositories/user.repository.interface';
import { FriendsService } from '../../../friends/application/services/friends.service';
import { MessageEntity } from '../../domain/entities/message.entity';
import {
  RoomEntity,
  RoomMemberProfile,
  RoomView,
} from '../../domain/entities/room.entity';
import {
  AuthenticatedSocketUser,
  RoomModerationState,
} from '../../domain/entities/user-presence.entity';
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

export interface JoinRoomResult {
  room: RoomView;
  previousRoomId: string | null;
  history: MessageEntity[];
  latestSeq: number;
  moderationState: RoomModerationState;
  isMuted: boolean;
}

@Injectable()
export class ChatService {
  constructor(
    @Inject(MESSAGE_REPOSITORY)
    private readonly messageRepository: IMessageRepository,
    @Inject(ROOM_REPOSITORY)
    private readonly roomRepository: IRoomRepository,
    @Inject(PRESENCE_STORE)
    private readonly presenceStore: IPresenceStore,
    @Inject(USER_REPOSITORY)
    private readonly userRepository: IUserRepository,
    private readonly friendsService: FriendsService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  public registerSocketConnection(
    socketId: string,
    user: Omit<AuthenticatedSocketUser, 'socketId' | 'currentRoom'>,
  ): { user: AuthenticatedSocketUser; isFirstSocket: boolean } {
    const result = this.presenceStore.registerSocket(socketId, user);

    const event: ChatUserConnectedEvent = {
      socketId,
      username: result.user.username,
      isAdmin: result.user.role === 'admin',
      timestamp: Date.now(),
    };
    this.eventEmitter.emit(CHAT_INTEGRATION_EVENTS.USER_CONNECTED, event);

    return result;
  }

  public async handleSocketDisconnect(socketId: string): Promise<{
    user: AuthenticatedSocketUser;
    wentOffline: boolean;
    lastSeenAt: string | null;
  } | null> {
    const removed = this.presenceStore.removeSocket(socketId);
    if (!removed) return null;

    const lastRoomId = removed.user.currentRoom;
    if (lastRoomId) {
      const leftEvent: ChatRoomLeftEvent = {
        socketId,
        username: removed.user.username,
        roomId: lastRoomId,
        timestamp: Date.now(),
      };
      this.eventEmitter.emit(CHAT_INTEGRATION_EVENTS.ROOM_LEFT, leftEvent);
    }

    let lastSeenAt: string | null = null;
    if (removed.wentOffline) {
      const now = new Date();
      lastSeenAt = now.toISOString();
      await this.userRepository.updateLastSeen(removed.user.userId, now);
    }

    const disconnectEvent: ChatUserDisconnectedEvent = {
      socketId,
      username: removed.user.username,
      lastRoomId,
      timestamp: Date.now(),
    };
    this.eventEmitter.emit(
      CHAT_INTEGRATION_EVENTS.USER_DISCONNECTED,
      disconnectEvent,
    );

    return {
      user: removed.user,
      wentOffline: removed.wentOffline,
      lastSeenAt,
    };
  }

  public getUserBySocketId(socketId: string): AuthenticatedSocketUser | null {
    return this.presenceStore.getBySocketId(socketId);
  }

  public getOnlineUserIds(): Set<string> {
    return this.presenceStore.getOnlineUserIds();
  }

  public isUserOnline(userId: string): boolean {
    return this.presenceStore.isUserOnline(userId);
  }

  public getSocketsByUserId(userId: string): string[] {
    return this.presenceStore.getSocketsByUserId(userId);
  }

  public async getUserRooms(userId: string): Promise<RoomView[]> {
    const rooms = await this.roomRepository.findUserRooms(userId);
    return this.enrichRooms(rooms);
  }

  public async enrichRoom(room: RoomEntity): Promise<RoomView> {
    const [enriched] = await this.enrichRooms([room]);
    return enriched;
  }

  public async startDirectMessage(
    currentUserId: string,
    friendUserId: string,
  ): Promise<RoomView> {
    if (currentUserId === friendUserId) {
      throw new Error('You cannot start a direct message with yourself.');
    }

    const areFriends = await this.friendsService.areFriends(
      currentUserId,
      friendUserId,
    );
    if (!areFriends) {
      throw new Error(
        'Forbidden: You can only start a direct message with accepted friends.',
      );
    }

    const [u1, u2] = [currentUserId, friendUserId].sort();
    const roomId = `dm:${u1}:${u2}`;

    let room = await this.roomRepository.findByRoomId(roomId);
    if (!room) {
      room = await this.roomRepository.create({
        roomId,
        type: 'dm',
        name: '',
        createdBy: currentUserId,
        members: [u1, u2],
        admins: [],
      });
    }

    return this.enrichRoom(room);
  }

  public async createGroup(
    currentUserId: string,
    name: string,
    memberIds: string[],
  ): Promise<{ room: RoomView; systemMessage: MessageEntity }> {
    const trimmedName = name.trim().slice(0, 50);
    if (trimmedName.length < 2) {
      throw new Error('Group name must be at least 2 characters.');
    }

    const uniqueInvitedIds = Array.from(
      new Set(memberIds.filter((id) => id && id !== currentUserId)),
    );

    const acceptedFriendIds = new Set(
      await this.friendsService.getAcceptedFriendIds(currentUserId),
    );
    for (const memberId of uniqueInvitedIds) {
      if (!acceptedFriendIds.has(memberId)) {
        throw new Error(
          'Forbidden: You can only add accepted friends to a private group.',
        );
      }
    }

    const creator = await this.userRepository.findById(currentUserId);
    const roomId = `grp_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const allMembers = [currentUserId, ...uniqueInvitedIds];

    const created = await this.roomRepository.create({
      roomId,
      type: 'group',
      name: trimmedName,
      createdBy: currentUserId,
      members: allMembers,
      admins: [currentUserId],
    });

    const createdEvent: ChatRoomCreatedEvent = {
      roomId: created.roomId,
      name: created.name,
      createdBy: creator?.username ?? currentUserId,
      timestamp: Date.now(),
    };
    this.eventEmitter.emit(CHAT_INTEGRATION_EVENTS.ROOM_CREATED, createdEvent);

    const systemMessage = await this.createSystemMessage(
      created.roomId,
      `${creator?.displayName ?? 'Admin'} created the private group "${created.name}".`,
    );

    return {
      room: await this.enrichRoom(created),
      systemMessage,
    };
  }

  public async addGroupMembers(
    currentUserId: string,
    roomId: string,
    memberIds: string[],
  ): Promise<{
    room: RoomView;
    addedMemberIds: string[];
    systemMessage: MessageEntity;
  }> {
    const room = await this.roomRepository.findByRoomId(roomId);
    if (!room || room.type !== 'group') {
      throw new Error('Private group not found.');
    }
    if (!room.admins.includes(currentUserId)) {
      throw new Error('Forbidden: Only group admins can add members.');
    }

    const acceptedFriendIds = new Set(
      await this.friendsService.getAcceptedFriendIds(currentUserId),
    );
    const toAdd = Array.from(
      new Set(
        memberIds.filter((id) => id && !room.members.includes(id)),
      ),
    );
    if (toAdd.length === 0) {
      throw new Error('No new members selected to add.');
    }

    for (const id of toAdd) {
      if (!acceptedFriendIds.has(id)) {
        throw new Error(
          'Forbidden: You can only add your accepted friends to this group.',
        );
      }
    }

    const updated = await this.roomRepository.addMembers(roomId, toAdd);
    if (!updated) {
      throw new Error('Failed to update group members.');
    }

    const [actor, addedUsers] = await Promise.all([
      this.userRepository.findById(currentUserId),
      this.userRepository.findByIds(toAdd),
    ]);
    const addedNames = addedUsers.map((u) => u.displayName).join(', ');
    const systemMessage = await this.createSystemMessage(
      roomId,
      `${actor?.displayName ?? 'Admin'} added ${addedNames} to the group.`,
    );

    return {
      room: await this.enrichRoom(updated),
      addedMemberIds: toAdd,
      systemMessage,
    };
  }

  public async removeGroupMember(
    currentUserId: string,
    roomId: string,
    targetUserId: string,
  ): Promise<{
    room: RoomView;
    removedUserId: string;
    systemMessage: MessageEntity;
  }> {
    const room = await this.roomRepository.findByRoomId(roomId);
    if (!room || room.type !== 'group') {
      throw new Error('Private group not found.');
    }
    if (!room.members.includes(targetUserId)) {
      throw new Error('User is not a member of this group.');
    }
    const [actor, target] = await Promise.all([
      this.userRepository.findById(currentUserId),
      this.userRepository.findById(targetUserId),
    ]);

    const isSelfLeave = currentUserId === targetUserId;
    const canRemove =
      isSelfLeave ||
      room.admins.includes(currentUserId) ||
      actor?.role === 'admin';
    if (!canRemove) {
      throw new Error(
        'Forbidden: Only group admins or platform admins can kick/remove members.',
      );
    }

    const updated = await this.roomRepository.removeMember(roomId, targetUserId);
    if (!updated) {
      throw new Error('Failed to remove member from group.');
    }

    const content = isSelfLeave
      ? `${target?.displayName ?? 'A member'} left the group.`
      : `${target?.displayName ?? 'A member'} was kicked/removed from the group by ${actor?.displayName ?? 'Admin'}.`;

    const systemMessage = await this.createSystemMessage(roomId, content);

    return {
      room: await this.enrichRoom(updated),
      removedUserId: targetUserId,
      systemMessage,
    };
  }

  public async verifyRoomMembership(
    userId: string,
    roomId: string,
  ): Promise<RoomEntity> {
    const room = await this.roomRepository.findByRoomId(roomId);
    if (!room || !room.members.includes(userId)) {
      throw new Error(
        'Forbidden: You are not a member of this private conversation.',
      );
    }
    return room;
  }

  public async joinRoom(
    socketId: string,
    roomId: string,
  ): Promise<JoinRoomResult> {
    const user = this.presenceStore.getBySocketId(socketId);
    if (!user) {
      throw new Error('Unauthorized: Socket is not authenticated.');
    }

    const room = await this.verifyRoomMembership(user.userId, roomId);

    const previousRoomId = user.currentRoom;
    if (previousRoomId && previousRoomId !== room.roomId) {
      const leftEvent: ChatRoomLeftEvent = {
        socketId: user.socketId,
        username: user.username,
        roomId: previousRoomId,
        timestamp: Date.now(),
      };
      this.eventEmitter.emit(CHAT_INTEGRATION_EVENTS.ROOM_LEFT, leftEvent);
    }

    this.presenceStore.setUserRoom(socketId, room.roomId);

    const joinedEvent: ChatRoomJoinedEvent = {
      socketId: user.socketId,
      username: user.username,
      roomId: room.roomId,
      roomName: room.name || undefined,
      previousRoomId,
      timestamp: Date.now(),
    };
    this.eventEmitter.emit(CHAT_INTEGRATION_EVENTS.ROOM_JOINED, joinedEvent);

    const history = await this.messageRepository.findRecentByRoom(
      room.roomId,
      100,
    );
    const latestSeq =
      history.length > 0
        ? history[history.length - 1].seq
        : await this.messageRepository.getLatestSeq(room.roomId);

    return {
      room: await this.enrichRoom(room),
      previousRoomId,
      history,
      latestSeq,
      moderationState: this.presenceStore.getRoomModerationState(room.roomId),
      isMuted: this.presenceStore.isUserMuted(room.roomId, user.userId),
    };
  }

  public leaveRoom(socketId: string, roomId: string): void {
    const user = this.presenceStore.getBySocketId(socketId);
    if (!user) return;

    if (user.currentRoom === roomId) {
      this.presenceStore.setUserRoom(socketId, null);
    }

    const leftEvent: ChatRoomLeftEvent = {
      socketId: user.socketId,
      username: user.username,
      roomId,
      timestamp: Date.now(),
    };
    this.eventEmitter.emit(CHAT_INTEGRATION_EVENTS.ROOM_LEFT, leftEvent);
  }

  public async sendMessage(
    socketId: string,
    roomId: string,
    content: string,
  ): Promise<{ message: MessageEntity; room: RoomEntity }> {
    const user = this.presenceStore.getBySocketId(socketId);
    if (!user) {
      throw new Error('Unauthorized: Socket is not authenticated.');
    }

    const cleanContent = content.trim();
    if (!cleanContent) {
      throw new Error('Message content cannot be empty.');
    }

    const room = await this.verifyRoomMembership(user.userId, roomId);

    const message = await this.messageRepository.create({
      roomId: room.roomId,
      sender: user.username,
      content: cleanContent,
      type: 'text',
      isAdmin: user.role === 'admin' || room.admins.includes(user.userId),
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

    return { message, room };
  }

  private async createSystemMessage(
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

  private async enrichRooms(rooms: RoomEntity[]): Promise<RoomView[]> {
    if (rooms.length === 0) return [];

    const allMemberIds = new Set<string>();
    for (const r of rooms) {
      for (const m of r.members) {
        allMemberIds.add(m);
      }
    }

    const users = await this.userRepository.findByIds(Array.from(allMemberIds));
    const userMap = new Map(users.map((u) => [u.id, u]));
    const onlineIds = this.presenceStore.getOnlineUserIds();

    return rooms.map((room) => {
      const memberProfiles: RoomMemberProfile[] = room.members
        .map((memberId) => {
          const u = userMap.get(memberId);
          if (!u) return null;
          return {
            userId: u.id,
            username: u.username,
            displayName: u.displayName,
            role: u.role,
            isGroupAdmin: room.admins.includes(u.id),
            isOnline: onlineIds.has(u.id),
            lastSeenAt: u.lastSeenAt ? u.lastSeenAt.toISOString() : null,
          };
        })
        .filter((p): p is RoomMemberProfile => p !== null);

      return {
        id: room.id,
        roomId: room.roomId,
        type: room.type,
        name: room.name,
        createdBy: room.createdBy,
        members: room.members,
        admins: room.admins,
        memberProfiles,
        createdAt: room.createdAt.toISOString(),
      };
    });
  }
}

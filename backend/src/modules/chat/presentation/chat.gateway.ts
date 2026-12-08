import { Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import {
  FRIEND_INTEGRATION_EVENTS,
  FriendRemovedEvent,
  FriendRequestAcceptedEvent,
  FriendRequestSentEvent,
} from '../../../shared/events/friend-integration.events';
import { AuthService } from '../../auth/application/services/auth.service';
import {
  AUTH_COOKIE_NAME,
  extractCookieValue,
} from '../../auth/infrastructure/config/auth-cookie.config';
import { FriendsService } from '../../friends/application/services/friends.service';
import {
  AddGroupMembersDto,
  CreateGroupDto,
  GroupModerationDto,
  JoinRoomDto,
  LeaveRoomDto,
  RemoveGroupMemberDto,
  SendMessageDto,
  StartDirectMessageDto,
  SyncMessagesDto,
  TypingDto,
} from '../application/dto/chat.dto';
import { AdminModerationService } from '../application/services/admin-moderation.service';
import { ChatService } from '../application/services/chat.service';
import { MessageSyncService } from '../application/services/message-sync.service';
import { RateLimiterService } from '../application/services/rate-limiter.service';

@WebSocketGateway({
  cors: {
    origin: (process.env.CORS_ORIGIN || 'http://localhost:3000')
      .split(',')
      .map((o) => o.trim()),
    credentials: true,
  },
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  public server: Server;

  private readonly logger = new Logger(ChatGateway.name);

  constructor(
    private readonly authService: AuthService,
    private readonly friendsService: FriendsService,
    private readonly chatService: ChatService,
    private readonly messageSyncService: MessageSyncService,
    private readonly rateLimiterService: RateLimiterService,
    private readonly adminModerationService: AdminModerationService,
  ) {}

  public async handleConnection(client: Socket): Promise<void> {
    try {
      const token = this.extractToken(client);
      if (!token) {
        client.emit('authError', {
          message: 'Missing authentication token. Please sign in.',
        });
        client.disconnect(true);
        return;
      }

      const payload = await this.authService.verifyToken(token);
      const profile = await this.authService.getProfileById(payload.sub);

      const { isFirstSocket } = this.chatService.registerSocketConnection(
        client.id,
        {
          userId: profile.id,
          username: profile.username,
          displayName: profile.displayName,
          role: profile.role,
        },
      );

      // Join personal room for targeted real-time notifications
      await client.join(this.userChannel(profile.id));

      const [rooms, friendsOverview] = await Promise.all([
        this.chatService.getUserRooms(profile.id),
        this.friendsService.getFriendsOverview(
          profile.id,
          this.chatService.getOnlineUserIds(),
        ),
      ]);

      client.emit('authenticated', {
        user: profile,
        rooms,
        friendsOverview,
        onlineUserIds: Array.from(this.chatService.getOnlineUserIds()),
      });

      this.logger.log(
        `Authenticated user connected: ${profile.username} (${client.id})`,
      );

      // Notify accepted friends (with lastSeenAt) AND broadcast lightweight presence to all connected sockets
      if (isFirstSocket) {
        const friendIds = await this.friendsService.getAcceptedFriendIds(
          profile.id,
        );
        for (const friendId of friendIds) {
          this.server.to(this.userChannel(friendId)).emit('friendPresenceUpdate', {
            userId: profile.id,
            isOnline: true,
            lastSeenAt: null,
          });
        }
        this.server.emit('userPresenceUpdate', {
          userId: profile.id,
          isOnline: true,
        });
      }
    } catch (error) {
      this.logger.warn(
        `Rejected unauthenticated socket ${client.id}: ${
          error instanceof Error ? error.message : 'Invalid token'
        }`,
      );
      client.emit('authError', {
        message: 'Invalid or expired authentication token.',
      });
      client.disconnect(true);
    }
  }

  public async handleDisconnect(client: Socket): Promise<void> {
    const result = await this.chatService.handleSocketDisconnect(client.id);
    if (!result) return;

    const { user, wentOffline, lastSeenAt } = result;
    this.logger.log(`User disconnected: ${user.username} (${client.id})`);

    if (user.currentRoom) {
      client.to(user.currentRoom).emit('userTyping', {
        roomId: user.currentRoom,
        userId: user.userId,
        username: user.username,
        displayName: user.displayName,
        isTyping: false,
      });
    }

    if (wentOffline) {
      const friendIds = await this.friendsService.getAcceptedFriendIds(
        user.userId,
      );
      for (const friendId of friendIds) {
        this.server.to(this.userChannel(friendId)).emit('friendPresenceUpdate', {
          userId: user.userId,
          isOnline: false,
          lastSeenAt,
        });
      }
      this.server.emit('userPresenceUpdate', {
        userId: user.userId,
        isOnline: false,
      });
    }
  }

  // --- Real-Time Friend Request Event Listeners (EventEmitter2) ---

  @OnEvent(FRIEND_INTEGRATION_EVENTS.REQUEST_SENT)
  public handleFriendRequestSent(event: FriendRequestSentEvent): void {
    this.server.to(this.userChannel(event.recipientId)).emit('friendRequestReceived', {
      friendshipId: event.friendshipId,
      userId: event.requester.id,
      username: event.requester.username,
      displayName: event.requester.displayName,
      role: event.requester.role,
      createdAt: event.createdAt,
    });
  }

  @OnEvent(FRIEND_INTEGRATION_EVENTS.REQUEST_ACCEPTED)
  public handleFriendRequestAccepted(event: FriendRequestAcceptedEvent): void {
    const requesterOnline = this.chatService.isUserOnline(event.requesterId);
    const recipientOnline = this.chatService.isUserOnline(event.recipientId);

    this.server.to(this.userChannel(event.requesterId)).emit('friendRequestAccepted', {
      friendshipId: event.friendshipId,
      friend: {
        friendshipId: event.friendshipId,
        userId: event.recipient.id,
        username: event.recipient.username,
        displayName: event.recipient.displayName,
        role: event.recipient.role,
        isOnline: recipientOnline,
        lastSeenAt: event.recipient.lastSeenAt,
      },
    });

    this.server.to(this.userChannel(event.recipientId)).emit('friendRequestAccepted', {
      friendshipId: event.friendshipId,
      friend: {
        friendshipId: event.friendshipId,
        userId: event.requester.id,
        username: event.requester.username,
        displayName: event.requester.displayName,
        role: event.requester.role,
        isOnline: requesterOnline,
        lastSeenAt: event.requester.lastSeenAt,
      },
    });
  }

  @OnEvent(FRIEND_INTEGRATION_EVENTS.REMOVED)
  public handleFriendRemoved(event: FriendRemovedEvent): void {
    const payload = {
      friendshipId: event.friendshipId,
      userIdA: event.userIdA,
      userIdB: event.userIdB,
      removedByUserId: event.removedByUserId,
    };
    this.server.to(this.userChannel(event.userIdA)).emit('friendRemoved', payload);
    this.server.to(this.userChannel(event.userIdB)).emit('friendRemoved', payload);
  }

  // --- Direct Messages & Private Invite-Only Groups ---

  @SubscribeMessage('startDirectMessage')
  public async handleStartDirectMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: StartDirectMessageDto,
  ): Promise<void> {
    const user = this.chatService.getUserBySocketId(client.id);
    if (!user) {
      client.emit('authError', { message: 'Unauthorized' });
      return;
    }

    try {
      const room = await this.chatService.startDirectMessage(
        user.userId,
        payload.friendUserId,
      );

      for (const memberId of room.members) {
        this.server.to(this.userChannel(memberId)).emit('roomUpserted', { room });
      }

      await this.handleJoinRoom(client, { roomId: room.roomId });
    } catch (error) {
      client.emit('roomError', {
        message:
          error instanceof Error
            ? error.message
            : 'Could not start direct message',
      });
    }
  }

  @SubscribeMessage('createGroup')
  public async handleCreateGroup(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: CreateGroupDto,
  ): Promise<void> {
    const user = this.chatService.getUserBySocketId(client.id);
    if (!user) {
      client.emit('authError', { message: 'Unauthorized' });
      return;
    }

    try {
      const { room } = await this.chatService.createGroup(
        user.userId,
        payload.name,
        payload.memberIds ?? [],
      );

      for (const memberId of room.members) {
        this.server.to(this.userChannel(memberId)).emit('roomUpserted', { room });
      }

      await this.handleJoinRoom(client, { roomId: room.roomId });
    } catch (error) {
      client.emit('roomError', {
        message:
          error instanceof Error ? error.message : 'Could not create group',
      });
    }
  }

  @SubscribeMessage('addGroupMembers')
  public async handleAddGroupMembers(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: AddGroupMembersDto,
  ): Promise<void> {
    const user = this.chatService.getUserBySocketId(client.id);
    if (!user) {
      client.emit('authError', { message: 'Unauthorized' });
      return;
    }

    try {
      const { room, addedMemberIds, systemMessage } =
        await this.chatService.addGroupMembers(
          user.userId,
          payload.roomId,
          payload.memberIds ?? [],
        );

      for (const addedId of addedMemberIds) {
        this.server.to(this.userChannel(addedId)).emit('roomUpserted', { room });
      }
      for (const memberId of room.members) {
        this.server.to(this.userChannel(memberId)).emit('roomUpdated', { room });
      }
      this.server.to(room.roomId).emit('newMessage', systemMessage);
    } catch (error) {
      client.emit('roomError', {
        message:
          error instanceof Error
            ? error.message
            : 'Could not add members to group',
      });
    }
  }

  @SubscribeMessage('removeGroupMember')
  public async handleRemoveGroupMember(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: RemoveGroupMemberDto,
  ): Promise<void> {
    const user = this.chatService.getUserBySocketId(client.id);
    if (!user) {
      client.emit('authError', { message: 'Unauthorized' });
      return;
    }

    try {
      const { room, removedUserId, systemMessage } =
        await this.chatService.removeGroupMember(
          user.userId,
          payload.roomId,
          payload.targetUserId,
        );

      // Force removed user's sockets out of the Socket.IO room
      const removedSockets = this.chatService.getSocketsByUserId(removedUserId);
      for (const socketId of removedSockets) {
        const targetSocket = this.server.sockets.sockets.get(socketId);
        if (targetSocket) {
          await targetSocket.leave(payload.roomId);
        }
      }

      this.server
        .to(this.userChannel(removedUserId))
        .emit('removedFromRoom', {
          roomId: payload.roomId,
          reason:
            user.userId === removedUserId
              ? 'You left the group.'
              : `You were removed from "${room.name}" by ${user.displayName}.`,
        });

      for (const memberId of room.members) {
        this.server.to(this.userChannel(memberId)).emit('roomUpdated', { room });
      }
      this.server.to(payload.roomId).emit('newMessage', systemMessage);
    } catch (error) {
      client.emit('roomError', {
        message:
          error instanceof Error
            ? error.message
            : 'Could not remove member from group',
      });
    }
  }

  @SubscribeMessage('leaveGroup')
  public async handleLeaveGroup(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: LeaveRoomDto,
  ): Promise<void> {
    const user = this.chatService.getUserBySocketId(client.id);
    if (!user) return;
    await this.handleRemoveGroupMember(client, {
      roomId: payload.roomId,
      targetUserId: user.userId,
    });
  }

  // --- Room Join / Leave / Messaging / Sync / Typing / Moderation ---

  @SubscribeMessage('joinRoom')
  public async handleJoinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: JoinRoomDto,
  ): Promise<void> {
    try {
      const result = await this.chatService.joinRoom(client.id, payload.roomId);
      const user = this.chatService.getUserBySocketId(client.id);

      if (result.previousRoomId && result.previousRoomId !== result.room.roomId) {
        await client.leave(result.previousRoomId);
        if (user) {
          client.to(result.previousRoomId).emit('userTyping', {
            roomId: result.previousRoomId,
            userId: user.userId,
            username: user.username,
            displayName: user.displayName,
            isTyping: false,
          });
        }
      }

      await client.join(result.room.roomId);

      client.emit('roomHistory', {
        roomId: result.room.roomId,
        room: result.room,
        messages: result.history,
        latestSeq: result.latestSeq,
        moderationState: result.moderationState,
        isMuted: result.isMuted,
      });
    } catch (error) {
      client.emit('joinRoomError', {
        roomId: payload.roomId,
        message:
          error instanceof Error ? error.message : 'Failed to join room',
      });
    }
  }

  @SubscribeMessage('leaveRoom')
  public async handleLeaveRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: LeaveRoomDto,
  ): Promise<void> {
    const user = this.chatService.getUserBySocketId(client.id);
    if (user) {
      client.to(payload.roomId).emit('userTyping', {
        roomId: payload.roomId,
        userId: user.userId,
        username: user.username,
        displayName: user.displayName,
        isTyping: false,
      });
    }
    await client.leave(payload.roomId);
    this.chatService.leaveRoom(client.id, payload.roomId);
  }

  @SubscribeMessage('sendMessage')
  public async handleSendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: SendMessageDto,
  ): Promise<void> {
    const user = this.chatService.getUserBySocketId(client.id);
    if (!user) {
      client.emit('authError', { message: 'Please sign in before messaging.' });
      return;
    }

    const roomId = payload.roomId?.trim();
    if (!roomId) return;

    if (this.adminModerationService.isUserMuted(roomId, user.userId)) {
      client.emit('userMutedError', {
        roomId,
        message: 'You are currently muted in this group and cannot send messages.',
      });
      return;
    }

    const rateCheck = this.rateLimiterService.checkAndRecord(user.userId);
    if (!rateCheck.allowed) {
      client.emit('rateLimitExceeded', {
        roomId,
        message: `Rate limit exceeded: max ${rateCheck.limit} messages per second. Please wait ${(rateCheck.retryAfterMs / 1000).toFixed(1)}s.`,
        retryAfterMs: rateCheck.retryAfterMs,
        limit: rateCheck.limit,
        windowMs: rateCheck.windowMs,
      });
      return;
    }

    try {
      const { message, room } = await this.chatService.sendMessage(
        client.id,
        roomId,
        payload.content,
      );

      client.to(roomId).emit('userTyping', {
        roomId,
        userId: user.userId,
        username: user.username,
        displayName: user.displayName,
        isTyping: false,
      });

      // Broadcast strictly to authorized sockets currently joined in roomId
      this.server.to(roomId).emit('newMessage', message);

      // Notify other room members who are online in another room (for unread badges)
      for (const memberId of room.members) {
        if (memberId === user.userId) continue;
        const memberSockets = this.chatService.getSocketsByUserId(memberId);
        for (const socketId of memberSockets) {
          const memberPresence = this.chatService.getUserBySocketId(socketId);
          if (memberPresence && memberPresence.currentRoom !== roomId) {
            const targetSocket = this.server.sockets.sockets.get(socketId);
            targetSocket?.emit('roomMessageNotification', {
              roomId,
              roomType: room.type,
              roomName: room.name,
              sender: user.displayName,
              senderUsername: user.username,
              content: message.content,
              seq: message.seq,
              createdAt: message.createdAt,
            });
          }
        }
      }
    } catch (error) {
      client.emit('messageError', {
        roomId,
        message:
          error instanceof Error ? error.message : 'Failed to send message',
      });
    }
  }

  @SubscribeMessage('typingStart')
  public async handleTypingStart(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: TypingDto,
  ): Promise<void> {
    const user = this.chatService.getUserBySocketId(client.id);
    if (!user || !payload.roomId) return;

    try {
      await this.chatService.verifyRoomMembership(user.userId, payload.roomId);
      client.to(payload.roomId).emit('userTyping', {
        roomId: payload.roomId,
        userId: user.userId,
        username: user.username,
        displayName: user.displayName,
        isTyping: true,
      });
    } catch {
      // Silently ignore unauthorized typing events
    }
  }

  @SubscribeMessage('typingStop')
  public async handleTypingStop(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: TypingDto,
  ): Promise<void> {
    const user = this.chatService.getUserBySocketId(client.id);
    if (!user || !payload.roomId) return;

    try {
      await this.chatService.verifyRoomMembership(user.userId, payload.roomId);
      client.to(payload.roomId).emit('userTyping', {
        roomId: payload.roomId,
        userId: user.userId,
        username: user.username,
        displayName: user.displayName,
        isTyping: false,
      });
    } catch {
      // Silently ignore unauthorized typing events
    }
  }

  @SubscribeMessage('syncMessages')
  public async handleSyncMessages(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: SyncMessagesDto,
  ): Promise<void> {
    const user = this.chatService.getUserBySocketId(client.id);
    if (!user || !payload.roomId) return;

    try {
      await this.chatService.verifyRoomMembership(user.userId, payload.roomId);
      const result = await this.messageSyncService.getMissedMessages(
        payload.roomId,
        payload.lastSeq ?? 0,
      );
      client.emit('missedMessages', result);
    } catch (error) {
      client.emit('joinRoomError', {
        roomId: payload.roomId,
        message:
          error instanceof Error ? error.message : 'Forbidden: Access denied',
      });
    }
  }

  @SubscribeMessage('adminMute')
  public async handleAdminMute(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: GroupModerationDto,
  ): Promise<void> {
    try {
      const result = await this.adminModerationService.muteUser(
        client.id,
        payload.roomId,
        payload.targetUserId,
      );

      this.server.to(this.userChannel(result.targetUserId)).emit('userMutedStatus', {
        roomId: payload.roomId,
        isMuted: true,
      });
      this.server.to(payload.roomId).emit('newMessage', result.systemMessage);
      this.server
        .to(payload.roomId)
        .emit('moderationStateUpdate', result.moderationState);
    } catch (error) {
      client.emit('adminError', {
        message:
          error instanceof Error ? error.message : 'Failed to mute user',
      });
    }
  }

  @SubscribeMessage('adminUnmute')
  public async handleAdminUnmute(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: GroupModerationDto,
  ): Promise<void> {
    try {
      const result = await this.adminModerationService.unmuteUser(
        client.id,
        payload.roomId,
        payload.targetUserId,
      );

      this.server.to(this.userChannel(result.targetUserId)).emit('userMutedStatus', {
        roomId: payload.roomId,
        isMuted: false,
      });
      this.server.to(payload.roomId).emit('newMessage', result.systemMessage);
      this.server
        .to(payload.roomId)
        .emit('moderationStateUpdate', result.moderationState);
    } catch (error) {
      client.emit('adminError', {
        message:
          error instanceof Error ? error.message : 'Failed to unmute user',
      });
    }
  }

  private userChannel(userId: string): string {
    return `user:${userId}`;
  }

  private extractToken(client: Socket): string | null {
    const cookieHeader = client.handshake.headers?.cookie;
    const cookieToken = extractCookieValue(cookieHeader, AUTH_COOKIE_NAME);
    if (cookieToken && cookieToken.trim().length > 0) {
      return cookieToken.trim();
    }
    return null;
  }
}

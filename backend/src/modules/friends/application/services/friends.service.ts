import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  FRIEND_INTEGRATION_EVENTS,
  FriendRemovedEvent,
  FriendRequestAcceptedEvent,
  FriendRequestSentEvent,
} from '../../../../shared/events/friend-integration.events';
import {
  IUserRepository,
  USER_REPOSITORY,
} from '../../../auth/domain/repositories/user.repository.interface';
import {
  FriendProfile,
  FriendRequestView,
  FriendshipEntity,
  FriendsOverview,
  RelationshipStatus,
  UserSearchResult,
} from '../../domain/entities/friendship.entity';
import {
  FRIENDSHIP_REPOSITORY,
  IFriendshipRepository,
} from '../../domain/repositories/friendship.repository.interface';

@Injectable()
export class FriendsService {
  constructor(
    @Inject(FRIENDSHIP_REPOSITORY)
    private readonly friendshipRepository: IFriendshipRepository,
    @Inject(USER_REPOSITORY)
    private readonly userRepository: IUserRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  public async searchGlobalUsers(
    currentUserId: string,
    query: string,
    limit = 25,
  ): Promise<UserSearchResult[]> {
    const users = await this.userRepository.searchUsers(
      query,
      currentUserId,
      limit,
    );
    if (users.length === 0) return [];

    const relationships =
      await this.friendshipRepository.findRelationshipsWithUsers(
        currentUserId,
        users.map((u) => u.id),
      );
    const byPairKey = new Map<string, FriendshipEntity>();
    for (const rel of relationships) {
      byPairKey.set(rel.pairKey, rel);
    }

    return users.map((user) => {
      const pairKey = [currentUserId, user.id].sort().join(':');
      const rel = byPairKey.get(pairKey);

      let relationshipStatus: RelationshipStatus = 'none';
      let friendshipId: string | null = null;

      if (rel) {
        if (rel.status === 'accepted') {
          relationshipStatus = 'friends';
          friendshipId = rel.id;
        } else if (rel.status === 'pending') {
          relationshipStatus =
            rel.requesterId === currentUserId
              ? 'pending_sent'
              : 'pending_received';
          friendshipId = rel.id;
        }
      }

      return {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
        relationshipStatus,
        friendshipId,
      };
    });
  }

  public async sendFriendRequest(
    requesterId: string,
    recipientId: string,
  ): Promise<FriendshipEntity> {
    if (requesterId === recipientId) {
      throw new BadRequestException('You cannot send a friend request to yourself.');
    }

    const [requester, recipient] = await Promise.all([
      this.userRepository.findById(requesterId),
      this.userRepository.findById(recipientId),
    ]);
    if (!requester) {
      throw new NotFoundException('Requester account not found.');
    }
    if (!recipient) {
      throw new NotFoundException('Target user not found.');
    }

    const pairKey = [requesterId, recipientId].sort().join(':');
    const existing = await this.friendshipRepository.findByPairKey(pairKey);

    let friendship: FriendshipEntity;
    if (existing) {
      if (existing.status === 'accepted') {
        throw new ConflictException('You are already friends with this user.');
      }
      if (existing.status === 'pending') {
        throw new ConflictException(
          existing.requesterId === requesterId
            ? 'Friend request already sent.'
            : 'This user has already sent you a friend request. Accept it instead.',
        );
      }
      // Previously rejected -> allow re-requesting
      const updated = await this.friendshipRepository.updateStatus(
        existing.id,
        'pending',
        requesterId,
        recipientId,
      );
      if (!updated) {
        throw new NotFoundException('Failed to update friend request.');
      }
      friendship = updated;
    } else {
      friendship = await this.friendshipRepository.createRequest(
        requesterId,
        recipientId,
        pairKey,
      );
    }

    const event: FriendRequestSentEvent = {
      friendshipId: friendship.id,
      requesterId: requester.id,
      recipientId: recipient.id,
      requester: {
        id: requester.id,
        username: requester.username,
        displayName: requester.displayName,
        role: requester.role,
      },
      createdAt: friendship.createdAt.toISOString(),
    };
    this.eventEmitter.emit(FRIEND_INTEGRATION_EVENTS.REQUEST_SENT, event);

    return friendship;
  }

  public async respondToRequest(
    userId: string,
    friendshipId: string,
    action: 'accept' | 'reject',
  ): Promise<FriendshipEntity> {
    const existing = await this.friendshipRepository.findById(friendshipId);
    if (!existing) {
      throw new NotFoundException('Friend request not found.');
    }
    if (existing.recipientId !== userId) {
      throw new ForbiddenException(
        'Only the recipient can respond to this friend request.',
      );
    }
    if (existing.status !== 'pending') {
      throw new ConflictException('This friend request is no longer pending.');
    }

    const nextStatus = action === 'accept' ? 'accepted' : 'rejected';
    const updated = await this.friendshipRepository.updateStatus(
      existing.id,
      nextStatus,
    );
    if (!updated) {
      throw new NotFoundException('Friend request not found.');
    }

    if (nextStatus === 'accepted') {
      const [requester, recipient] = await Promise.all([
        this.userRepository.findById(updated.requesterId),
        this.userRepository.findById(updated.recipientId),
      ]);
      if (requester && recipient) {
        const event: FriendRequestAcceptedEvent = {
          friendshipId: updated.id,
          requesterId: requester.id,
          recipientId: recipient.id,
          requester: {
            id: requester.id,
            username: requester.username,
            displayName: requester.displayName,
            role: requester.role,
            lastSeenAt: requester.lastSeenAt
              ? requester.lastSeenAt.toISOString()
              : null,
          },
          recipient: {
            id: recipient.id,
            username: recipient.username,
            displayName: recipient.displayName,
            role: recipient.role,
            lastSeenAt: recipient.lastSeenAt
              ? recipient.lastSeenAt.toISOString()
              : null,
          },
          acceptedAt: updated.updatedAt.toISOString(),
        };
        this.eventEmitter.emit(
          FRIEND_INTEGRATION_EVENTS.REQUEST_ACCEPTED,
          event,
        );
      }
    }

    return updated;
  }

  public async cancelOrRemoveFriend(
    userId: string,
    friendshipId: string,
  ): Promise<void> {
    const existing = await this.friendshipRepository.findById(friendshipId);
    if (!existing) {
      throw new NotFoundException('Friendship or request not found.');
    }

    const isParticipant =
      existing.requesterId === userId || existing.recipientId === userId;
    if (!isParticipant) {
      throw new ForbiddenException('You are not part of this relationship.');
    }

    if (existing.status === 'pending' && existing.requesterId !== userId) {
      throw new ForbiddenException(
        'Only the sender can cancel a pending request; recipients should reject it.',
      );
    }

    await this.friendshipRepository.deleteById(existing.id);

    const event: FriendRemovedEvent = {
      friendshipId: existing.id,
      userIdA: existing.requesterId,
      userIdB: existing.recipientId,
      removedByUserId: userId,
    };
    this.eventEmitter.emit(FRIEND_INTEGRATION_EVENTS.REMOVED, event);
  }

  public async getFriendsOverview(
    userId: string,
    onlineUserIds: Set<string> = new Set(),
  ): Promise<FriendsOverview> {
    const [accepted, incoming, outgoing] = await Promise.all([
      this.friendshipRepository.findAcceptedFriendsForUser(userId),
      this.friendshipRepository.findPendingIncoming(userId),
      this.friendshipRepository.findPendingOutgoing(userId),
    ]);

    const relatedUserIds = new Set<string>();
    for (const f of accepted) {
      relatedUserIds.add(f.requesterId === userId ? f.recipientId : f.requesterId);
    }
    for (const req of incoming) {
      relatedUserIds.add(req.requesterId);
    }
    for (const req of outgoing) {
      relatedUserIds.add(req.recipientId);
    }

    const users = await this.userRepository.findByIds(
      Array.from(relatedUserIds),
    );
    const userMap = new Map(users.map((u) => [u.id, u]));

    const friends: FriendProfile[] = [];
    for (const f of accepted) {
      const friendId = f.requesterId === userId ? f.recipientId : f.requesterId;
      const profile = userMap.get(friendId);
      if (profile) {
        friends.push({
          friendshipId: f.id,
          userId: profile.id,
          username: profile.username,
          displayName: profile.displayName,
          role: profile.role,
          isOnline: onlineUserIds.has(profile.id),
          lastSeenAt: profile.lastSeenAt
            ? profile.lastSeenAt.toISOString()
            : null,
        });
      }
    }

    const incomingRequests: FriendRequestView[] = [];
    for (const req of incoming) {
      const profile = userMap.get(req.requesterId);
      if (profile) {
        incomingRequests.push({
          friendshipId: req.id,
          userId: profile.id,
          username: profile.username,
          displayName: profile.displayName,
          role: profile.role,
          createdAt: req.createdAt.toISOString(),
        });
      }
    }

    const outgoingRequests: FriendRequestView[] = [];
    for (const req of outgoing) {
      const profile = userMap.get(req.recipientId);
      if (profile) {
        outgoingRequests.push({
          friendshipId: req.id,
          userId: profile.id,
          username: profile.username,
          displayName: profile.displayName,
          role: profile.role,
          createdAt: req.createdAt.toISOString(),
        });
      }
    }

    return {
      friends,
      incomingRequests,
      outgoingRequests,
    };
  }

  public async getAcceptedFriendIds(userId: string): Promise<string[]> {
    const accepted =
      await this.friendshipRepository.findAcceptedFriendsForUser(userId);
    return accepted.map((f) =>
      f.requesterId === userId ? f.recipientId : f.requesterId,
    );
  }

  public async areFriends(userIdA: string, userIdB: string): Promise<boolean> {
    return this.friendshipRepository.areFriends(userIdA, userIdB);
  }
}

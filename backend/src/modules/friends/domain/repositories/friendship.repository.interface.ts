import {
  FriendshipEntity,
  FriendshipStatus,
} from '../entities/friendship.entity';

export const FRIENDSHIP_REPOSITORY = Symbol('FRIENDSHIP_REPOSITORY');

export interface IFriendshipRepository {
  findById(id: string): Promise<FriendshipEntity | null>;
  findByPairKey(pairKey: string): Promise<FriendshipEntity | null>;
  createRequest(
    requesterId: string,
    recipientId: string,
    pairKey: string,
  ): Promise<FriendshipEntity>;
  updateStatus(
    id: string,
    status: FriendshipStatus,
    requesterId?: string,
    recipientId?: string,
  ): Promise<FriendshipEntity | null>;
  deleteById(id: string): Promise<void>;
  findAcceptedFriendsForUser(userId: string): Promise<FriendshipEntity[]>;
  findPendingIncoming(userId: string): Promise<FriendshipEntity[]>;
  findPendingOutgoing(userId: string): Promise<FriendshipEntity[]>;
  findRelationshipsWithUsers(
    currentUserId: string,
    targetUserIds: string[],
  ): Promise<FriendshipEntity[]>;
  areFriends(userIdA: string, userIdB: string): Promise<boolean>;
}

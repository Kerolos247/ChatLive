import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  FriendshipEntity,
  FriendshipStatus,
} from '../../domain/entities/friendship.entity';
import { IFriendshipRepository } from '../../domain/repositories/friendship.repository.interface';
import {
  FriendshipDocument,
  FriendshipRecord,
} from '../schemas/friendship.schema';

@Injectable()
export class MongoFriendshipRepository implements IFriendshipRepository {
  constructor(
    @InjectModel(FriendshipRecord.name)
    private readonly friendshipModel: Model<FriendshipDocument>,
  ) {}

  public async findById(id: string): Promise<FriendshipEntity | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    const doc = await this.friendshipModel.findById(id).exec();
    return doc ? this.toEntity(doc) : null;
  }

  public async findByPairKey(pairKey: string): Promise<FriendshipEntity | null> {
    const doc = await this.friendshipModel.findOne({ pairKey }).exec();
    return doc ? this.toEntity(doc) : null;
  }

  public async createRequest(
    requesterId: string,
    recipientId: string,
    pairKey: string,
  ): Promise<FriendshipEntity> {
    const doc = await this.friendshipModel.create({
      requesterId,
      recipientId,
      pairKey,
      status: 'pending',
    });
    return this.toEntity(doc);
  }

  public async updateStatus(
    id: string,
    status: FriendshipStatus,
    requesterId?: string,
    recipientId?: string,
  ): Promise<FriendshipEntity | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    const update: Record<string, unknown> = { status };
    if (requesterId) update.requesterId = requesterId;
    if (recipientId) update.recipientId = recipientId;

    const doc = await this.friendshipModel
      .findByIdAndUpdate(id, { $set: update }, { new: true })
      .exec();
    return doc ? this.toEntity(doc) : null;
  }

  public async deleteById(id: string): Promise<void> {
    if (!Types.ObjectId.isValid(id)) return;
    await this.friendshipModel.findByIdAndDelete(id).exec();
  }

  public async findAcceptedFriendsForUser(
    userId: string,
  ): Promise<FriendshipEntity[]> {
    const docs = await this.friendshipModel
      .find({
        status: 'accepted',
        $or: [{ requesterId: userId }, { recipientId: userId }],
      })
      .sort({ updatedAt: -1 })
      .exec();
    return docs.map((doc) => this.toEntity(doc));
  }

  public async findPendingIncoming(
    userId: string,
  ): Promise<FriendshipEntity[]> {
    const docs = await this.friendshipModel
      .find({ recipientId: userId, status: 'pending' })
      .sort({ createdAt: -1 })
      .exec();
    return docs.map((doc) => this.toEntity(doc));
  }

  public async findPendingOutgoing(
    userId: string,
  ): Promise<FriendshipEntity[]> {
    const docs = await this.friendshipModel
      .find({ requesterId: userId, status: 'pending' })
      .sort({ createdAt: -1 })
      .exec();
    return docs.map((doc) => this.toEntity(doc));
  }

  public async findRelationshipsWithUsers(
    currentUserId: string,
    targetUserIds: string[],
  ): Promise<FriendshipEntity[]> {
    if (targetUserIds.length === 0) return [];
    const pairKeys = targetUserIds.map((targetId) =>
      [currentUserId, targetId].sort().join(':'),
    );
    const docs = await this.friendshipModel
      .find({ pairKey: { $in: pairKeys } })
      .exec();
    return docs.map((doc) => this.toEntity(doc));
  }

  public async areFriends(userIdA: string, userIdB: string): Promise<boolean> {
    const pairKey = [userIdA, userIdB].sort().join(':');
    const doc = await this.friendshipModel
      .findOne({ pairKey, status: 'accepted' })
      .exec();
    return Boolean(doc);
  }

  private toEntity(doc: FriendshipDocument): FriendshipEntity {
    return {
      id: doc._id.toString(),
      requesterId: doc.requesterId,
      recipientId: doc.recipientId,
      pairKey: doc.pairKey,
      status: doc.status,
      createdAt: doc.createdAt ?? new Date(),
      updatedAt: doc.updatedAt ?? new Date(),
    };
  }
}

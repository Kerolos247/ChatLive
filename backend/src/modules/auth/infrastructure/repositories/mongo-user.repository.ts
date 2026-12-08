import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  CreateUserInput,
  UserEntity,
} from '../../domain/entities/user.entity';
import { IUserRepository } from '../../domain/repositories/user.repository.interface';
import { UserDocument, UserRecord } from '../schemas/user.schema';

@Injectable()
export class MongoUserRepository implements IUserRepository {
  constructor(
    @InjectModel(UserRecord.name)
    private readonly userModel: Model<UserDocument>,
  ) {}

  public async create(input: CreateUserInput): Promise<UserEntity> {
    const doc = await this.userModel.create({
      username: input.username.trim().toLowerCase(),
      displayName: input.displayName.trim(),
      passwordHash: input.passwordHash,
      role: input.role,
      lastSeenAt: null,
    });
    return this.toEntity(doc);
  }

  public async findById(id: string): Promise<UserEntity | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    const doc = await this.userModel.findById(id).exec();
    return doc ? this.toEntity(doc) : null;
  }

  public async findByIds(ids: string[]): Promise<UserEntity[]> {
    const validIds = ids.filter((id) => Types.ObjectId.isValid(id));
    if (validIds.length === 0) return [];
    const docs = await this.userModel
      .find({ _id: { $in: validIds } })
      .exec();
    return docs.map((doc) => this.toEntity(doc));
  }

  public async findByUsername(username: string): Promise<UserEntity | null> {
    const normalized = username.trim().toLowerCase();
    const doc = await this.userModel.findOne({ username: normalized }).exec();
    return doc ? this.toEntity(doc) : null;
  }

  public async searchUsers(
    query: string,
    excludeUserId: string,
    limit = 20,
  ): Promise<UserEntity[]> {
    const trimmed = query.trim();
    const filter: Record<string, unknown> = {};
    if (Types.ObjectId.isValid(excludeUserId)) {
      filter._id = { $ne: new Types.ObjectId(excludeUserId) };
    }
    if (trimmed.length > 0) {
      const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [{ username: regex }, { displayName: regex }];
    }

    const docs = await this.userModel
      .find(filter)
      .sort({ username: 1 })
      .limit(limit)
      .exec();
    return docs.map((doc) => this.toEntity(doc));
  }

  public async updateLastSeen(userId: string, date: Date): Promise<void> {
    if (!Types.ObjectId.isValid(userId)) return;
    await this.userModel
      .updateOne({ _id: userId }, { $set: { lastSeenAt: date } })
      .exec();
  }

  private toEntity(doc: UserDocument): UserEntity {
    return {
      id: doc._id.toString(),
      username: doc.username,
      displayName: doc.displayName,
      passwordHash: doc.passwordHash,
      role: doc.role,
      lastSeenAt: doc.lastSeenAt ?? null,
      createdAt: doc.createdAt ?? new Date(),
    };
  }
}

import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  CreateRoomInput,
  RoomEntity,
} from '../../domain/entities/room.entity';
import { IRoomRepository } from '../../domain/repositories/room.repository.interface';
import { RoomDocument, RoomRecord } from '../schemas/room.schema';

@Injectable()
export class MongoRoomRepository implements IRoomRepository {
  constructor(
    @InjectModel(RoomRecord.name)
    private readonly roomModel: Model<RoomDocument>,
  ) {}

  public async findByRoomId(roomId: string): Promise<RoomEntity | null> {
    const doc = await this.roomModel.findOne({ roomId }).exec();
    return doc ? this.toEntity(doc) : null;
  }

  public async findUserRooms(userId: string): Promise<RoomEntity[]> {
    const docs = await this.roomModel
      .find({ members: userId })
      .sort({ createdAt: -1 })
      .exec();
    return docs.map((doc) => this.toEntity(doc));
  }

  public async create(input: CreateRoomInput): Promise<RoomEntity> {
    const doc = await this.roomModel.create({
      roomId: input.roomId,
      type: input.type,
      name: input.name,
      createdBy: input.createdBy,
      members: Array.from(new Set(input.members)),
      admins: Array.from(new Set(input.admins)),
    });
    return this.toEntity(doc);
  }

  public async isMember(roomId: string, userId: string): Promise<boolean> {
    const count = await this.roomModel
      .countDocuments({ roomId, members: userId })
      .exec();
    return count > 0;
  }

  public async addMembers(
    roomId: string,
    memberIds: string[],
  ): Promise<RoomEntity | null> {
    const doc = await this.roomModel
      .findOneAndUpdate(
        { roomId },
        { $addToSet: { members: { $each: memberIds } } },
        { new: true },
      )
      .exec();
    return doc ? this.toEntity(doc) : null;
  }

  public async removeMember(
    roomId: string,
    memberId: string,
  ): Promise<RoomEntity | null> {
    const doc = await this.roomModel
      .findOneAndUpdate(
        { roomId },
        { $pull: { members: memberId, admins: memberId } },
        { new: true },
      )
      .exec();
    return doc ? this.toEntity(doc) : null;
  }

  private toEntity(doc: RoomDocument): RoomEntity {
    return {
      id: doc._id.toString(),
      roomId: doc.roomId,
      type: doc.type,
      name: doc.name,
      createdBy: doc.createdBy,
      members: doc.members ?? [],
      admins: doc.admins ?? [],
      createdAt: doc.createdAt ?? new Date(),
    };
  }
}

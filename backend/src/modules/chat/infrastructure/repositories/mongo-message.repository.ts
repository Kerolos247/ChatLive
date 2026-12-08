import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  CreateMessageInput,
  MessageEntity,
} from '../../domain/entities/message.entity';
import { IMessageRepository } from '../../domain/repositories/message.repository.interface';
import { MessageDocument, MessageRecord } from '../schemas/message.schema';
import {
  RoomSequenceDocument,
  RoomSequenceRecord,
} from '../schemas/room-sequence.schema';

@Injectable()
export class MongoMessageRepository implements IMessageRepository {
  constructor(
    @InjectModel(MessageRecord.name)
    private readonly messageModel: Model<MessageDocument>,
    @InjectModel(RoomSequenceRecord.name)
    private readonly sequenceModel: Model<RoomSequenceDocument>,
  ) {}

  public async create(input: CreateMessageInput): Promise<MessageEntity> {
    const seqDoc = await this.sequenceModel
      .findOneAndUpdate(
        { roomId: input.roomId },
        { $inc: { seq: 1 } },
        { upsert: true, new: true },
      )
      .exec();

    const created = await this.messageModel.create({
      seq: seqDoc.seq,
      roomId: input.roomId,
      sender: input.sender,
      content: input.content,
      type: input.type,
      isAdmin: Boolean(input.isAdmin),
    });

    return this.toEntity(created);
  }

  public async findRecentByRoom(
    roomId: string,
    limit = 100,
  ): Promise<MessageEntity[]> {
    const docs = await this.messageModel
      .find({ roomId })
      .sort({ seq: -1 })
      .limit(limit)
      .exec();

    return docs.reverse().map((doc) => this.toEntity(doc));
  }

  public async findAfterSeq(
    roomId: string,
    lastSeq: number,
  ): Promise<MessageEntity[]> {
    const docs = await this.messageModel
      .find({ roomId, seq: { $gt: lastSeq } })
      .sort({ seq: 1 })
      .exec();

    return docs.map((doc) => this.toEntity(doc));
  }

  public async getLatestSeq(roomId: string): Promise<number> {
    const seqDoc = await this.sequenceModel.findOne({ roomId }).exec();
    return seqDoc?.seq ?? 0;
  }

  public async countByRoom(roomId: string): Promise<number> {
    return this.messageModel.countDocuments({ roomId }).exec();
  }

  private toEntity(doc: MessageDocument): MessageEntity {
    return {
      id: doc._id.toString(),
      seq: doc.seq,
      roomId: doc.roomId,
      sender: doc.sender,
      content: doc.content,
      type: doc.type,
      isAdmin: doc.isAdmin,
      createdAt: doc.createdAt ?? new Date(),
    };
  }
}

import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { FriendshipStatus } from '../../domain/entities/friendship.entity';

export type FriendshipDocument = HydratedDocument<FriendshipRecord>;

@Schema({ collection: 'friendships', timestamps: true })
export class FriendshipRecord {
  @Prop({ required: true, index: true })
  requesterId: string;

  @Prop({ required: true, index: true })
  recipientId: string;

  @Prop({ required: true, unique: true, index: true })
  pairKey: string;

  @Prop({
    required: true,
    enum: ['pending', 'accepted', 'rejected'],
    default: 'pending',
    index: true,
  })
  status: FriendshipStatus;

  createdAt: Date;
  updatedAt: Date;
}

export const FriendshipSchema = SchemaFactory.createForClass(FriendshipRecord);

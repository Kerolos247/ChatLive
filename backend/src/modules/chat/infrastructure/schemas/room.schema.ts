import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { RoomType } from '../../domain/entities/room.entity';

export type RoomDocument = HydratedDocument<RoomRecord>;

@Schema({ collection: 'rooms', timestamps: { createdAt: true, updatedAt: false } })
export class RoomRecord {
  @Prop({ required: true, unique: true, index: true })
  roomId: string;

  @Prop({ required: true, enum: ['dm', 'group'], index: true })
  type: RoomType;

  @Prop({ default: '' })
  name: string;

  @Prop({ required: true })
  createdBy: string;

  @Prop({ type: [String], default: [], index: true })
  members: string[];

  @Prop({ type: [String], default: [] })
  admins: string[];

  createdAt: Date;
}

export const RoomSchema = SchemaFactory.createForClass(RoomRecord);

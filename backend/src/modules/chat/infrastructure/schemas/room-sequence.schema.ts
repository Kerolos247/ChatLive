import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type RoomSequenceDocument = HydratedDocument<RoomSequenceRecord>;

@Schema({ collection: 'room_sequences' })
export class RoomSequenceRecord {
  @Prop({ required: true, unique: true, index: true })
  roomId: string;

  @Prop({ required: true, default: 0 })
  seq: number;
}

export const RoomSequenceSchema =
  SchemaFactory.createForClass(RoomSequenceRecord);

import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type MessageDocument = HydratedDocument<MessageRecord>;

@Schema({ collection: 'messages', timestamps: { createdAt: true, updatedAt: false } })
export class MessageRecord {
  @Prop({ required: true, index: true })
  seq: number;

  @Prop({ required: true, index: true })
  roomId: string;

  @Prop({ required: true })
  sender: string;

  @Prop({ required: true })
  content: string;

  @Prop({ required: true, enum: ['text', 'system'], default: 'text' })
  type: 'text' | 'system';

  @Prop({ default: false })
  isAdmin: boolean;

  createdAt: Date;
}

export const MessageSchema = SchemaFactory.createForClass(MessageRecord);
MessageSchema.index({ roomId: 1, seq: 1 }, { unique: true });

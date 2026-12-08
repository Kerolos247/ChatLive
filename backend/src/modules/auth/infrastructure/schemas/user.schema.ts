import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { UserRole } from '../../domain/entities/user.entity';

export type UserDocument = HydratedDocument<UserRecord>;

@Schema({ collection: 'users', timestamps: { createdAt: true, updatedAt: false } })
export class UserRecord {
  @Prop({ required: true, unique: true, lowercase: true, trim: true, index: true })
  username: string;

  @Prop({ required: true, trim: true, index: true })
  displayName: string;

  @Prop({ required: true })
  passwordHash: string;

  @Prop({ required: true, enum: ['user', 'admin'], default: 'user' })
  role: UserRole;

  @Prop({ type: Date, default: null })
  lastSeenAt: Date | null;

  createdAt: Date;
}

export const UserSchema = SchemaFactory.createForClass(UserRecord);

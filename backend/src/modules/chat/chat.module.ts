import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { FriendsModule } from '../friends/friends.module';
import { AdminModerationService } from './application/services/admin-moderation.service';
import { ChatService } from './application/services/chat.service';
import { MessageSyncService } from './application/services/message-sync.service';
import { RateLimiterService } from './application/services/rate-limiter.service';
import { MESSAGE_REPOSITORY } from './domain/repositories/message.repository.interface';
import { PRESENCE_STORE } from './domain/repositories/presence.store.interface';
import { ROOM_REPOSITORY } from './domain/repositories/room.repository.interface';
import { InMemoryPresenceStore } from './infrastructure/adapters/in-memory-presence.store';
import { MongoMessageRepository } from './infrastructure/repositories/mongo-message.repository';
import { MongoRoomRepository } from './infrastructure/repositories/mongo-room.repository';
import {
  MessageRecord,
  MessageSchema,
} from './infrastructure/schemas/message.schema';
import {
  RoomSequenceRecord,
  RoomSequenceSchema,
} from './infrastructure/schemas/room-sequence.schema';
import { RoomRecord, RoomSchema } from './infrastructure/schemas/room.schema';
import { ChatController } from './presentation/chat.controller';
import { ChatGateway } from './presentation/chat.gateway';

@Module({
  imports: [
    AuthModule,
    FriendsModule,
    MongooseModule.forFeature([
      { name: MessageRecord.name, schema: MessageSchema },
      { name: RoomRecord.name, schema: RoomSchema },
      { name: RoomSequenceRecord.name, schema: RoomSequenceSchema },
    ]),
  ],
  controllers: [ChatController],
  providers: [
    ChatService,
    MessageSyncService,
    RateLimiterService,
    AdminModerationService,
    {
      provide: MESSAGE_REPOSITORY,
      useClass: MongoMessageRepository,
    },
    {
      provide: ROOM_REPOSITORY,
      useClass: MongoRoomRepository,
    },
    {
      provide: PRESENCE_STORE,
      useClass: InMemoryPresenceStore,
    },
    ChatGateway,
  ],
})
export class ChatModule {}

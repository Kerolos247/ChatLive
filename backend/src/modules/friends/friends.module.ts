import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { FriendsService } from './application/services/friends.service';
import { FRIENDSHIP_REPOSITORY } from './domain/repositories/friendship.repository.interface';
import { MongoFriendshipRepository } from './infrastructure/repositories/mongo-friendship.repository';
import {
  FriendshipRecord,
  FriendshipSchema,
} from './infrastructure/schemas/friendship.schema';
import { FriendsController } from './presentation/friends.controller';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([
      { name: FriendshipRecord.name, schema: FriendshipSchema },
    ]),
  ],
  controllers: [FriendsController],
  providers: [
    FriendsService,
    {
      provide: FRIENDSHIP_REPOSITORY,
      useClass: MongoFriendshipRepository,
    },
  ],
  exports: [FriendsService, FRIENDSHIP_REPOSITORY],
})
export class FriendsModule {}

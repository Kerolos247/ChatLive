import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtTokenPayload } from '../../auth/domain/entities/user.entity';
import { JwtAuthGuard } from '../../auth/presentation/guards/jwt-auth.guard';
import {
  RespondFriendRequestDto,
  SendFriendRequestDto,
} from '../application/dto/friends.dto';
import { FriendsService } from '../application/services/friends.service';

interface AuthenticatedRequest {
  user: JwtTokenPayload;
}

@UseGuards(JwtAuthGuard)
@Controller('api/friends')
export class FriendsController {
  constructor(private readonly friendsService: FriendsService) {}

  @Get('search')
  public async searchUsers(
    @Request() req: AuthenticatedRequest,
    @Query('q') query = '',
  ) {
    const users = await this.friendsService.searchGlobalUsers(
      req.user.sub,
      query,
    );
    return { users };
  }

  @Get()
  public async getFriends(@Request() req: AuthenticatedRequest) {
    return this.friendsService.getFriendsOverview(req.user.sub);
  }

  @Post('requests')
  public async sendRequest(
    @Request() req: AuthenticatedRequest,
    @Body() dto: SendFriendRequestDto,
  ) {
    const friendship = await this.friendsService.sendFriendRequest(
      req.user.sub,
      dto.recipientId,
    );
    return { friendship };
  }

  @Patch('requests/:id')
  public async respondToRequest(
    @Request() req: AuthenticatedRequest,
    @Param('id') friendshipId: string,
    @Body() dto: RespondFriendRequestDto,
  ) {
    const friendship = await this.friendsService.respondToRequest(
      req.user.sub,
      friendshipId,
      dto.action,
    );
    return { friendship };
  }

  @Delete(':id')
  public async removeFriendOrCancel(
    @Request() req: AuthenticatedRequest,
    @Param('id') friendshipId: string,
  ) {
    await this.friendsService.cancelOrRemoveFriend(req.user.sub, friendshipId);
    return { success: true };
  }
}

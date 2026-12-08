import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class JoinRoomDto {
  @IsString()
  @MinLength(1)
  roomId: string;
}

export class LeaveRoomDto {
  @IsString()
  @MinLength(1)
  roomId: string;
}

export class StartDirectMessageDto {
  @IsString()
  @MinLength(1)
  friendUserId: string;
}

export class CreateGroupDto {
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  name: string;

  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  memberIds: string[];
}

export class AddGroupMembersDto {
  @IsString()
  @MinLength(1)
  roomId: string;

  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  memberIds: string[];
}

export class RemoveGroupMemberDto {
  @IsString()
  @MinLength(1)
  roomId: string;

  @IsString()
  @MinLength(1)
  targetUserId: string;
}

export class SendMessageDto {
  @IsString()
  @MinLength(1)
  roomId: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  content: string;
}

export class TypingDto {
  @IsString()
  @MinLength(1)
  roomId: string;
}

export class SyncMessagesDto {
  @IsString()
  @MinLength(1)
  roomId: string;

  @IsInt()
  @Min(0)
  lastSeq: number;
}

export class GroupModerationDto {
  @IsString()
  @MinLength(1)
  roomId: string;

  @IsString()
  @MinLength(1)
  targetUserId: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  retryAfterMs: number;
  remaining: number;
  limit: number;
  windowMs: number;
}

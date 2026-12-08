import { IsIn, IsString, MinLength } from 'class-validator';

export class SendFriendRequestDto {
  @IsString()
  @MinLength(1)
  recipientId: string;
}

export class RespondFriendRequestDto {
  @IsIn(['accept', 'reject'])
  action: 'accept' | 'reject';
}

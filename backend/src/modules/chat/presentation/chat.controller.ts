import { Controller, Get } from '@nestjs/common';

@Controller('api')
export class ChatController {
  @Get('health')
  public getHealth() {
    return {
      status: 'ok',
      service: 'cs425-live-chat-backend',
      timestamp: new Date().toISOString(),
    };
  }
}

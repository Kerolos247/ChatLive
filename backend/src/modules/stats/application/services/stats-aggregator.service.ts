import { Inject, Injectable, MessageEvent } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { interval, map, Observable, startWith } from 'rxjs';
import {
  CHAT_INTEGRATION_EVENTS,
  ChatMessageSentEvent,
  ChatRoomCreatedEvent,
  ChatRoomJoinedEvent,
  ChatRoomLeftEvent,
  ChatUserConnectedEvent,
  ChatUserDisconnectedEvent,
} from '../../../../shared/events/chat-integration.events';
import { StatsSnapshotEntity } from '../../domain/entities/stats-snapshot.entity';
import {
  IStatsStore,
  STATS_STORE,
} from '../../domain/repositories/stats-store.interface';

@Injectable()
export class StatsAggregatorService {
  constructor(
    @Inject(STATS_STORE)
    private readonly statsStore: IStatsStore,
  ) {}

  @OnEvent(CHAT_INTEGRATION_EVENTS.MESSAGE_SENT)
  public handleMessageSent(event: ChatMessageSentEvent): void {
    this.statsStore.recordMessage(
      event.roomId,
      event.sender,
      event.type,
      event.timestamp,
    );
  }

  @OnEvent(CHAT_INTEGRATION_EVENTS.USER_CONNECTED)
  public handleUserConnected(event: ChatUserConnectedEvent): void {
    this.statsStore.recordUserConnected(event.socketId, event.username);
  }

  @OnEvent(CHAT_INTEGRATION_EVENTS.USER_DISCONNECTED)
  public handleUserDisconnected(event: ChatUserDisconnectedEvent): void {
    this.statsStore.recordUserDisconnected(event.socketId);
  }

  @OnEvent(CHAT_INTEGRATION_EVENTS.ROOM_JOINED)
  public handleRoomJoined(event: ChatRoomJoinedEvent): void {
    this.statsStore.recordRoomJoined(event.socketId, event.roomId, event.roomName);
  }

  @OnEvent(CHAT_INTEGRATION_EVENTS.ROOM_LEFT)
  public handleRoomLeft(event: ChatRoomLeftEvent): void {
    this.statsStore.recordRoomLeft(event.socketId, event.roomId);
  }

  @OnEvent(CHAT_INTEGRATION_EVENTS.ROOM_CREATED)
  public handleRoomCreated(event: ChatRoomCreatedEvent): void {
    this.statsStore.recordRoomCreated(event.roomId, event.name);
  }

  public getSnapshot(): StatsSnapshotEntity {
    return this.statsStore.getSnapshot();
  }

  public getStatsStream$(): Observable<MessageEvent> {
    return interval(1000).pipe(
      startWith(0),
      map(
        (): MessageEvent => ({
          data: this.statsStore.getSnapshot(),
        }),
      ),
    );
  }
}

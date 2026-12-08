import { Controller, Get, MessageEvent, Sse } from '@nestjs/common';
import { Observable } from 'rxjs';
import { StatsAggregatorService } from '../application/services/stats-aggregator.service';
import { StatsSnapshotEntity } from '../domain/entities/stats-snapshot.entity';

@Controller('stats')
export class StatsController {
  constructor(
    private readonly statsAggregatorService: StatsAggregatorService,
  ) {}

  @Sse('stream')
  public streamStats(): Observable<MessageEvent> {
    return this.statsAggregatorService.getStatsStream$();
  }

  @Get('snapshot')
  public getSnapshot(): StatsSnapshotEntity {
    return this.statsAggregatorService.getSnapshot();
  }
}

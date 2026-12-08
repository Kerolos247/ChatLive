import { Module } from '@nestjs/common';
import { StatsAggregatorService } from './application/services/stats-aggregator.service';
import { STATS_STORE } from './domain/repositories/stats-store.interface';
import { InMemoryStatsStore } from './infrastructure/adapters/in-memory-stats.store';
import { StatsController } from './presentation/stats.controller';

@Module({
  controllers: [StatsController],
  providers: [
    StatsAggregatorService,
    {
      provide: STATS_STORE,
      useClass: InMemoryStatsStore,
    },
  ],
})
export class StatsModule {}

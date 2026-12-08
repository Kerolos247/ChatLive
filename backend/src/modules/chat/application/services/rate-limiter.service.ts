import { Injectable } from '@nestjs/common';
import { RateLimitCheckResult } from '../dto/chat.dto';

/**
 * Sliding-window rate limiter enforcing a maximum of 2 messages per 1000ms
 * per user/socket identifier.
 */
@Injectable()
export class RateLimiterService {
  private readonly maxMessagesPerWindow = 2;
  private readonly windowMs = 1000;
  private readonly timestampsByKey = new Map<string, number[]>();

  public checkAndRecord(key: string): RateLimitCheckResult {
    const normalizedKey = key.trim().toLowerCase();
    const now = Date.now();
    const windowStart = now - this.windowMs;

    const existing = this.timestampsByKey.get(normalizedKey) ?? [];
    const recent = existing.filter((ts) => ts > windowStart);

    if (recent.length >= this.maxMessagesPerWindow) {
      const oldestInWindow = recent[0];
      const retryAfterMs = Math.max(50, oldestInWindow + this.windowMs - now);
      this.timestampsByKey.set(normalizedKey, recent);

      return {
        allowed: false,
        retryAfterMs,
        remaining: 0,
        limit: this.maxMessagesPerWindow,
        windowMs: this.windowMs,
      };
    }

    recent.push(now);
    this.timestampsByKey.set(normalizedKey, recent);

    return {
      allowed: true,
      retryAfterMs: 0,
      remaining: Math.max(0, this.maxMessagesPerWindow - recent.length),
      limit: this.maxMessagesPerWindow,
      windowMs: this.windowMs,
    };
  }

  public clearKey(key: string): void {
    this.timestampsByKey.delete(key.trim().toLowerCase());
  }
}

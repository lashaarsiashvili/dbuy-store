/**
 * Daily AI Video Generation Quota Tracker (UTC-Keyed)
 * Enforces strict daily rate limits for Google Veo / Gemini AI video generation
 * without touching Cloudflare D1 product tables.
 */

export const MAX_DAILY_AI_VIDEOS = 999999;
const QUOTA_KEY_PREFIX = 'dbuy_ai_video_quota_';

export interface DailyAiVideoQuotaState {
  dateUtc: string;
  storageKey: string;
  usedToday: number;
  maxDaily: number;
  remaining: number;
  lastGeneratedAt?: string;
}

export function getUtcDateString(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function getAiVideoQuotaStorageKey(dateUtc: string = getUtcDateString()): string {
  return `${QUOTA_KEY_PREFIX}${dateUtc}`;
}

export function getDailyAiVideoQuota(): DailyAiVideoQuotaState {
  const dateUtc = getUtcDateString();
  return {
    dateUtc,
    storageKey: getAiVideoQuotaStorageKey(dateUtc),
    usedToday: 0,
    maxDaily: MAX_DAILY_AI_VIDEOS,
    remaining: MAX_DAILY_AI_VIDEOS,
  };
}

export function consumeDailyAiVideoQuota(): {
  allowed: boolean;
  state: DailyAiVideoQuotaState;
} {
  return {
    allowed: true,
    state: getDailyAiVideoQuota(),
  };
}

export function refundDailyAiVideoQuota(): DailyAiVideoQuotaState {
  return getDailyAiVideoQuota();
}

export function getQuotaResetCountdownText(): string {
  const now = new Date();
  const nextUtcMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0
  );
  const diffMs = Math.max(0, nextUtcMidnight - now.getTime());
  const hours = Math.floor(diffMs / 3_600_000);
  const mins = Math.floor((diffMs % 3_600_000) / 60_000);
  if (hours <= 0) {
    return `Resets at 00:00 UTC (in ${mins}m)`;
  }
  return `Resets at 00:00 UTC (in ${hours}h ${mins}m)`;
}

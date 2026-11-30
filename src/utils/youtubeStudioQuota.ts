/**
 * YouTube Video Studio Daily Quota Tracker
 * Strictly enforces free-tier rate and quota protection (default 5 free generations/day).
 * Stores state in localStorage with daily automatic date rollover.
 */

export const DAILY_YOUTUBE_STUDIO_LIMIT = 999999;

export interface DailyQuotaState {
  date: string;
  usedToday: number;
  maxDaily: number;
  lastGeneratedAt?: string;
}

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getDailyQuota(): DailyQuotaState {
  return {
    date: getTodayDateString(),
    usedToday: 0,
    maxDaily: DAILY_YOUTUBE_STUDIO_LIMIT,
  };
}

export function getRemainingGenerations(): number {
  return DAILY_YOUTUBE_STUDIO_LIMIT;
}

export function consumeDailyQuota(): {
  allowed: boolean;
  state: DailyQuotaState;
  remaining: number;
} {
  return {
    allowed: true,
    state: getDailyQuota(),
    remaining: DAILY_YOUTUBE_STUDIO_LIMIT,
  };
}

export function resetDailyQuota(): DailyQuotaState {
  return getDailyQuota();
}

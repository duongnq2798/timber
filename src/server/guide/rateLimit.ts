export type RateLimitOptions = {
  perMinute: number;
  perDay: number;
  globalPerDay: number;
};

export type RateLimitResult = {
  ok: boolean;
  retryAfterSec?: number;
};

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

function withinWindow(times: number[], now: number, windowMs: number): number[] {
  return times.filter((time) => now - time < windowMs);
}

function retryAfterSeconds(
  times: number[],
  now: number,
  windowMs: number,
): number {
  const oldest = times[0];
  return Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
}

export function createRateLimiter(options: RateLimitOptions): {
  check(ip: string, now: number): RateLimitResult;
} {
  const perIp = new Map<string, number[]>();
  let global: number[] = [];

  function check(ip: string, now: number): RateLimitResult {
    const dayTimes = withinWindow(perIp.get(ip) ?? [], now, DAY_MS);
    const globalDayTimes = withinWindow(global, now, DAY_MS);
    const minuteTimes = withinWindow(dayTimes, now, MINUTE_MS);

    if (minuteTimes.length >= options.perMinute) {
      return {
        ok: false,
        retryAfterSec: retryAfterSeconds(minuteTimes, now, MINUTE_MS),
      };
    }
    if (dayTimes.length >= options.perDay) {
      return {
        ok: false,
        retryAfterSec: retryAfterSeconds(dayTimes, now, DAY_MS),
      };
    }
    if (globalDayTimes.length >= options.globalPerDay) {
      return {
        ok: false,
        retryAfterSec: retryAfterSeconds(globalDayTimes, now, DAY_MS),
      };
    }

    dayTimes.push(now);
    globalDayTimes.push(now);
    perIp.set(ip, dayTimes);
    global = globalDayTimes;
    return { ok: true };
  }

  return { check };
}

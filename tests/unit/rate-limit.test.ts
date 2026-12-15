import { describe, expect, it } from "vitest";
import { createRateLimiter } from "@/server/guide/rateLimit";

describe("rate limiter", () => {
  it("fails the sixth call in a minute with a positive retryAfterSec", () => {
    const limiter = createRateLimiter({
      perMinute: 5,
      perDay: 30,
      globalPerDay: 500,
    });
    const now = 1_000_000;

    for (let i = 0; i < 5; i += 1) {
      expect(limiter.check("203.0.113.7", now)).toEqual({ ok: true });
    }

    const sixth = limiter.check("203.0.113.7", now);
    expect(sixth.ok).toBe(false);
    expect(sixth.retryAfterSec).toBeGreaterThan(0);
  });

  it("passes again after 60 seconds", () => {
    const limiter = createRateLimiter({
      perMinute: 5,
      perDay: 30,
      globalPerDay: 500,
    });
    const now = 1_000_000;

    for (let i = 0; i < 5; i += 1) {
      limiter.check("203.0.113.7", now);
    }
    expect(limiter.check("203.0.113.7", now).ok).toBe(false);
    expect(limiter.check("203.0.113.7", now + 60_000).ok).toBe(true);
  });

  it("enforces the per-day cap per IP", () => {
    const limiter = createRateLimiter({
      perMinute: 100,
      perDay: 2,
      globalPerDay: 500,
    });

    expect(limiter.check("203.0.113.7", 0).ok).toBe(true);
    expect(limiter.check("203.0.113.7", 1_000).ok).toBe(true);
    const third = limiter.check("203.0.113.7", 2_000);
    expect(third.ok).toBe(false);
    expect(third.retryAfterSec).toBeGreaterThan(0);
    expect(limiter.check("198.51.100.9", 2_000).ok).toBe(true);
  });

  it("enforces the global daily cap across IPs", () => {
    const limiter = createRateLimiter({
      perMinute: 100,
      perDay: 100,
      globalPerDay: 2,
    });

    expect(limiter.check("203.0.113.7", 0).ok).toBe(true);
    expect(limiter.check("198.51.100.9", 0).ok).toBe(true);
    const third = limiter.check("192.0.2.5", 0);
    expect(third.ok).toBe(false);
    expect(third.retryAfterSec).toBeGreaterThan(0);
  });
});

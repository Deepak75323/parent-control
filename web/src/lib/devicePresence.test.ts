import {describe, expect, it} from 'vitest';
import {isDevicePresentOnline, PRESENCE_STALE_MS} from './devicePresence';

describe('isDevicePresentOnline', () => {
  const now = Date.parse('2026-12-12T21:46:00.000Z');

  it('returns false for REVOKED even with an active live stream', () => {
    expect(
      isDevicePresentOnline('REVOKED', '2026-12-12T21:45:00.000Z', now, {
        hasActiveLiveStream: true,
      }),
    ).toBe(false);
  });

  it('returns true when lastSeen is stale but a live stream is active', () => {
    const stale = new Date(now - PRESENCE_STALE_MS - 60_000).toISOString();
    expect(
      isDevicePresentOnline('OFFLINE', stale, now, {hasActiveLiveStream: true}),
    ).toBe(true);
  });

  it('returns false when lastSeen is stale and there is no live stream', () => {
    const stale = new Date(now - PRESENCE_STALE_MS - 60_000).toISOString();
    expect(isDevicePresentOnline('OFFLINE', stale, now)).toBe(false);
  });
});

import {describe, expect, it} from 'vitest';
import {isRetryableSendError, MAX_CONCURRENT_SENDS} from './useChatOutbox';

describe('isRetryableSendError', () => {
  it('retries when there is no response (network down / timeout)', () => {
    expect(isRetryableSendError(new Error('timeout of 15000ms exceeded'))).toBe(true);
  });
  it('retries server errors, request timeouts and rate limits', () => {
    for (const status of [500, 502, 503, 408, 429]) {
      expect(isRetryableSendError({response: {status}})).toBe(true);
    }
  });
  it('does not auto-retry client errors such as muted or not a member', () => {
    for (const status of [400, 401, 403, 404, 409]) {
      expect(isRetryableSendError({response: {status}})).toBe(false);
    }
  });
});

describe('outbox concurrency policy', () => {
  it('allows several in-flight sends so one stuck message cannot monopolize the queue', () => {
    expect(MAX_CONCURRENT_SENDS).toBeGreaterThanOrEqual(2);
    expect(MAX_CONCURRENT_SENDS).toBeLessThanOrEqual(6);
  });
});

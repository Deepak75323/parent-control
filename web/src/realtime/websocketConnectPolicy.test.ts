import {describe, expect, it} from 'vitest';
import {shouldStartNewHandshake} from './websocketConnectPolicy';

describe('shouldStartNewHandshake', () => {
  it('starts when there is no client', () => {
    expect(shouldStartNewHandshake(null)).toBe(true);
  });

  it('skips when already connected with the same access token', () => {
    expect(
      shouldStartNewHandshake({
        connected: true,
        active: true,
        connectToken: 'token-a',
        accessToken: 'token-a',
      }),
    ).toBe(false);
  });

  it('skips when a handshake is still in flight with the same access token', () => {
    expect(
      shouldStartNewHandshake({
        connected: false,
        active: true,
        connectToken: 'token-a',
        accessToken: 'token-a',
      }),
    ).toBe(false);
  });

  it('restarts when the access token was refreshed', () => {
    expect(
      shouldStartNewHandshake({
        connected: true,
        active: true,
        connectToken: 'token-a',
        accessToken: 'token-b',
      }),
    ).toBe(true);
  });

  it('restarts when the access token changed during an in-flight handshake', () => {
    expect(
      shouldStartNewHandshake({
        connected: false,
        active: true,
        connectToken: 'token-a',
        accessToken: 'token-b',
      }),
    ).toBe(true);
  });

  it('restarts when the prior client is inactive and disconnected', () => {
    expect(
      shouldStartNewHandshake({
        connected: false,
        active: false,
        connectToken: 'token-a',
        accessToken: 'token-a',
      }),
    ).toBe(true);
  });
});

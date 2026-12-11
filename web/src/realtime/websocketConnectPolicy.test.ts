import {describe, expect, it} from 'vitest';
import {shouldStartNewHandshake} from './websocketConnectPolicy';

describe('shouldStartNewHandshake', () => {
  it('starts when there is no client', () => {
    expect(shouldStartNewHandshake(null)).toBe(true);
  });

  it('skips when already connected', () => {
    expect(shouldStartNewHandshake({connected: true, active: true})).toBe(false);
  });

  it('skips when a handshake is still in flight', () => {
    expect(shouldStartNewHandshake({connected: false, active: true})).toBe(false);
  });

  it('restarts when the prior client is inactive and disconnected', () => {
    expect(shouldStartNewHandshake({connected: false, active: false})).toBe(true);
  });
});

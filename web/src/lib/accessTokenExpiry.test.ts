import {describe, expect, it} from 'vitest';
import {accessTokenNeedsRefresh} from './accessTokenExpiry';

function jwtWithExp(expSeconds: number): string {
  const payload = btoa(JSON.stringify({exp: expSeconds}))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  return `header.${payload}.sig`;
}

describe('accessTokenNeedsRefresh', () => {
  it('asks for a refresh when the access token is already expired', () => {
    const nowMs = Date.parse('2026-12-26T18:40:00.000Z');
    const token = jwtWithExp(Math.floor(nowMs / 1000) - 10);
    expect(accessTokenNeedsRefresh(token, nowMs)).toBe(true);
  });

  it('asks for a refresh when the access token expires within 30 seconds', () => {
    const nowMs = Date.parse('2026-12-26T18:40:00.000Z');
    const token = jwtWithExp(Math.floor(nowMs / 1000) + 20);
    expect(accessTokenNeedsRefresh(token, nowMs)).toBe(true);
  });

  it('keeps a token that is still valid for several minutes', () => {
    const nowMs = Date.parse('2026-12-26T18:40:00.000Z');
    const token = jwtWithExp(Math.floor(nowMs / 1000) + 10 * 60);
    expect(accessTokenNeedsRefresh(token, nowMs)).toBe(false);
  });

  it('does not refresh a token it cannot read', () => {
    expect(accessTokenNeedsRefresh('not-a-jwt', Date.now())).toBe(false);
  });
});

import {describe, expect, it, vi} from 'vitest';
import {
  leaveCallKeepaliveUrl,
  postLeaveCallKeepalive,
  shouldSweepStaleSelfFromActiveCall,
} from './chatCallLeaveKeepalive';

describe('shouldSweepStaleSelfFromActiveCall', () => {
  const call = {
    id: 'call-1',
    participants: [{userId: 'User-AAA'}, {userId: 'user-bbb'}],
  };

  it('is true when server still lists me but this tab is not joined (reload ghost)', () => {
    expect(
      shouldSweepStaleSelfFromActiveCall({
        activeCall: call,
        myUserId: 'user-aaa',
        locallyJoined: false,
        locallyJoinedCallId: null,
      }),
    ).toBe(true);
  });

  it('is false when this tab is actively joined to that call', () => {
    expect(
      shouldSweepStaleSelfFromActiveCall({
        activeCall: call,
        myUserId: 'user-aaa',
        locallyJoined: true,
        locallyJoinedCallId: 'call-1',
      }),
    ).toBe(false);
  });

  it('is false when I am not a participant', () => {
    expect(
      shouldSweepStaleSelfFromActiveCall({
        activeCall: call,
        myUserId: 'user-zzz',
        locallyJoined: false,
        locallyJoinedCallId: null,
      }),
    ).toBe(false);
  });

  it('is false when there is no active call', () => {
    expect(
      shouldSweepStaleSelfFromActiveCall({
        activeCall: null,
        myUserId: 'user-aaa',
        locallyJoined: false,
        locallyJoinedCallId: null,
      }),
    ).toBe(false);
  });
});

describe('postLeaveCallKeepalive', () => {
  it('posts leave with keepalive and Authorization', () => {
    const fetchImpl = vi.fn(async () => new Response(null, {status: 200}));
    const ok = postLeaveCallKeepalive({
      roomId: 'room-1',
      callId: 'call-1',
      accessToken: 'tok-123',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(leaveCallKeepaliveUrl('room-1', 'call-1'));
    expect(init).toMatchObject({
      method: 'POST',
      keepalive: true,
    });
    expect((init as RequestInit).headers).toMatchObject({
      Authorization: 'Bearer tok-123',
      'Content-Type': 'application/json',
    });
  });
});

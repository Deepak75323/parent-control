import {describe, expect, it, vi} from 'vitest';
import {
  applyVideoBitrateCap,
  createIceCandidateBatcher,
  localMediaConstraints,
} from './chatCallMedia';

describe('chatCallMedia', () => {
  it('requests audio-only when voice-first', () => {
    expect(localMediaConstraints(true)).toEqual({
      audio: expect.any(Object),
      video: false,
    });
  });

  it('caps width/height/fps for video calls', () => {
    const constraints = localMediaConstraints(false);
    expect(constraints.video).toMatchObject({
      width: {ideal: 640, max: 960},
      height: {ideal: 360, max: 540},
      frameRate: {ideal: 20, max: 24},
    });
  });

  it('sets maxBitrate on video senders', async () => {
    const setParameters = vi.fn(async () => undefined);
    const getParameters = vi.fn(() => ({encodings: [{}]}));
    const pc = {
      getSenders: () => [
        {track: {kind: 'audio'}, getParameters, setParameters},
        {track: {kind: 'video'}, getParameters, setParameters},
      ],
    } as unknown as RTCPeerConnection;

    await applyVideoBitrateCap(pc, 600_000);

    expect(setParameters).toHaveBeenCalledTimes(1);
    expect(setParameters.mock.calls[0]![0].encodings[0].maxBitrate).toBe(600_000);
  });

  it('batches ICE candidates and flushes on end-of-candidates', () => {
    vi.useFakeTimers();
    const send = vi.fn();
    const batcher = createIceCandidateBatcher(send, 40);
    batcher.push({candidate: 'a'});
    batcher.push({candidate: 'b'});
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(40);
    expect(send).toHaveBeenCalledTimes(2);
    batcher.push({candidate: 'c'});
    batcher.push(null);
    expect(send).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});

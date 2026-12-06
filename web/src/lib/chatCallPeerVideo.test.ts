import {beforeAll, describe, expect, it, vi} from 'vitest';
import {
  assignSrcObject,
  isMostlyBlackImageData,
  isRemoteCameraOff,
  peerAudioOnlyIdentityKey,
  peerCameraOffLabel,
  peerVideoOnlyIdentityKey,
  peerVideoTrackIdentityKey,
  shouldShowPeerVideoPlaceholder,
  shouldTreatPeerVideoAsOff,
  syncAudioOnlyStream,
  syncVideoOnlyStream,
} from './chatCallPeerVideo';

function fakeTrack(
  id: string,
  kind: 'audio' | 'video',
  enabled = true,
  muted = false,
  readyState: MediaStreamTrackState = 'live',
): MediaStreamTrack {
  return {
    id,
    kind,
    enabled,
    muted,
    readyState,
  } as MediaStreamTrack;
}

function fakeStream(tracks: MediaStreamTrack[]): MediaStream {
  const list = [...tracks];
  const api = {
    getTracks: () => list.slice(),
    getVideoTracks: () => list.filter(t => t.kind === 'video'),
    getAudioTracks: () => list.filter(t => t.kind === 'audio'),
    addTrack: vi.fn((track: MediaStreamTrack) => {
      if (!list.includes(track)) {
        list.push(track);
      }
    }),
    removeTrack: vi.fn((track: MediaStreamTrack) => {
      const i = list.indexOf(track);
      if (i >= 0) {
        list.splice(i, 1);
      }
    }),
  };
  return api as unknown as MediaStream;
}

beforeAll(() => {
  // Node vitest has no MediaStream — stub enough for sync* helpers.
  (
    globalThis as unknown as {
      MediaStream: new (tracks?: MediaStreamTrack[]) => MediaStream;
    }
  ).MediaStream = class {
    constructor(tracks: MediaStreamTrack[] = []) {
      return fakeStream(tracks);
    }
  } as unknown as new (tracks?: MediaStreamTrack[]) => MediaStream;
});

describe('peerVideoTrackIdentityKey', () => {
  it('is stable across enabled / readyState flicker', () => {
    const a = fakeStream([fakeTrack('v1', 'video', true), fakeTrack('a1', 'audio', true)]);
    const b = fakeStream([fakeTrack('v1', 'video', false), fakeTrack('a1', 'audio', false)]);
    expect(peerVideoTrackIdentityKey(a)).toBe(peerVideoTrackIdentityKey(b));
  });

  it('changes when a track is replaced', () => {
    const a = fakeStream([fakeTrack('v1', 'video')]);
    const b = fakeStream([fakeTrack('v2', 'video')]);
    expect(peerVideoTrackIdentityKey(a)).not.toBe(peerVideoTrackIdentityKey(b));
  });
});

describe('peerVideoOnlyIdentityKey / peerAudioOnlyIdentityKey', () => {
  it('ignores the other kind', () => {
    const stream = fakeStream([fakeTrack('v1', 'video'), fakeTrack('a1', 'audio')]);
    expect(peerVideoOnlyIdentityKey(stream)).toBe('v1');
    expect(peerAudioOnlyIdentityKey(stream)).toBe('a1');
  });
});

describe('isRemoteCameraOff', () => {
  it('is true when the only video track is muted (blocked camera)', () => {
    const stream = fakeStream([fakeTrack('v1', 'video', true, true)]);
    expect(isRemoteCameraOff(stream)).toBe(true);
  });

  it('is true when video is disabled by the peer', () => {
    const stream = fakeStream([fakeTrack('v1', 'video', false, false)]);
    expect(isRemoteCameraOff(stream)).toBe(true);
  });

  it('is false when live unmuted video is flowing', () => {
    const stream = fakeStream([fakeTrack('v1', 'video', true, false)]);
    expect(isRemoteCameraOff(stream)).toBe(false);
  });

  it('is true when there is no video track at all', () => {
    const stream = fakeStream([fakeTrack('a1', 'audio')]);
    expect(isRemoteCameraOff(stream)).toBe(true);
  });
});

describe('shouldShowPeerVideoPlaceholder', () => {
  it('keeps video visible once a frame arrived even if briefly re-checking', () => {
    expect(
      shouldShowPeerVideoPlaceholder({
        hasStream: true,
        cameraOff: false,
        hasFrame: true,
      }),
    ).toBe(false);
  });

  it('shows placeholder when camera is off', () => {
    expect(
      shouldShowPeerVideoPlaceholder({
        hasStream: true,
        cameraOff: true,
        hasFrame: true,
      }),
    ).toBe(true);
  });
});

describe('peerCameraOffLabel', () => {
  it('uses Camera is off when unavailable', () => {
    expect(peerCameraOffLabel(true)).toBe('Camera is off');
  });
});

describe('isMostlyBlackImageData', () => {
  it('detects near-black frames from a disabled camera', () => {
    const data = new Uint8ClampedArray(4 * 4 * 4); // all zeros
    expect(isMostlyBlackImageData(data)).toBe(true);
  });

  it('rejects a bright frame', () => {
    const data = new Uint8ClampedArray([200, 180, 160, 255, 210, 190, 170, 255]);
    expect(isMostlyBlackImageData(data)).toBe(false);
  });
});

describe('shouldTreatPeerVideoAsOff', () => {
  it('is true for live tracks that only paint black frames', () => {
    const stream = fakeStream([fakeTrack('v1', 'video', true, false)]);
    expect(shouldTreatPeerVideoAsOff({stream, blankFrame: true})).toBe(true);
  });

  it('is false when the track is live and frames are not blank', () => {
    const stream = fakeStream([fakeTrack('v1', 'video', true, false)]);
    expect(shouldTreatPeerVideoAsOff({stream, blankFrame: false})).toBe(false);
  });
});

describe('assignSrcObject', () => {
  it('skips re-assign when the stream is already bound', () => {
    const stream = fakeStream([fakeTrack('v1', 'video')]);
    const el = {srcObject: stream as MediaStream | null};
    expect(assignSrcObject(el as HTMLMediaElement, stream)).toBe(false);
    expect(el.srcObject).toBe(stream);
  });

  it('assigns when the element has a different stream', () => {
    const stream = fakeStream([fakeTrack('v1', 'video')]);
    const el = {srcObject: null as MediaStream | null};
    expect(assignSrcObject(el as HTMLMediaElement, stream)).toBe(true);
    expect(el.srcObject).toBe(stream);
  });
});

describe('syncVideoOnlyStream', () => {
  it('reuses the same MediaStream when video tracks are unchanged', () => {
    const v1 = fakeTrack('v1', 'video');
    const a1 = fakeTrack('a1', 'audio');
    const source = fakeStream([v1, a1]);
    const first = syncVideoOnlyStream(source, null);
    expect(first?.getVideoTracks().map(t => t.id)).toEqual(['v1']);
    expect(first?.getAudioTracks() ?? []).toEqual([]);

    // Mute/deafen only flips audio.enabled on the source — preview stream must stay identical.
    a1.enabled = false;
    const second = syncVideoOnlyStream(source, first);
    expect(second).toBe(first);
  });

  it('updates in place when the video track is replaced (screen share)', () => {
    const cam = fakeTrack('cam', 'video');
    const screen = fakeTrack('screen', 'video');
    const source = fakeStream([cam]);
    const preview = syncVideoOnlyStream(source, null)!;

    source.removeTrack(cam);
    source.addTrack(screen);
    const next = syncVideoOnlyStream(source, preview);
    expect(next).toBe(preview);
    expect(preview.removeTrack).toHaveBeenCalledWith(cam);
    expect(preview.addTrack).toHaveBeenCalledWith(screen);
  });
});

describe('syncAudioOnlyStream', () => {
  it('reuses the same MediaStream across deafen toggles', () => {
    const a1 = fakeTrack('a1', 'audio');
    const source = fakeStream([fakeTrack('v1', 'video'), a1]);
    const first = syncAudioOnlyStream(source, null);
    a1.enabled = false;
    const second = syncAudioOnlyStream(source, first);
    expect(second).toBe(first);
  });
});

/** Media constraints + bitrate caps for Lounge mesh calls (low delay, bounded uplink). */

export const CALL_VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  width: {ideal: 640, max: 960},
  height: {ideal: 360, max: 540},
  frameRate: {ideal: 20, max: 24},
  facingMode: 'user',
};

export const CALL_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

/** Camera uplink cap — mesh uploads once per peer, so keep this modest. */
export const CALL_CAMERA_MAX_BITRATE = 600_000;
/** Screen share needs more detail but still bounded. */
export const CALL_SCREEN_MAX_BITRATE = 1_200_000;

export function localMediaConstraints(audioOnly: boolean): MediaStreamConstraints {
  return {
    audio: CALL_AUDIO_CONSTRAINTS,
    video: audioOnly ? false : CALL_VIDEO_CONSTRAINTS,
  };
}

export async function applyVideoBitrateCap(
  pc: RTCPeerConnection,
  maxBitrate: number,
): Promise<void> {
  for (const sender of pc.getSenders()) {
    if (sender.track?.kind !== 'video') {
      continue;
    }
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    for (const encoding of params.encodings) {
      encoding.maxBitrate = maxBitrate;
      encoding.maxFramerate = encoding.maxFramerate ?? 24;
    }
    try {
      await sender.setParameters(params);
    } catch {
      /* Older browsers / unset encodings — ignore. */
    }
  }
}

/** Debounce ICE trickle posts: flush after quiet period or when gathering ends. */
export function createIceCandidateBatcher(
  send: (candidate: RTCIceCandidateInit) => void,
  flushMs = 40,
) {
  let buffer: RTCIceCandidateInit[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  function flush() {
    if (timer != null) {
      clearTimeout(timer);
      timer = null;
    }
    const batch = buffer;
    buffer = [];
    for (const candidate of batch) {
      send(candidate);
    }
  }

  return {
    push(candidate: RTCIceCandidateInit | null) {
      if (!candidate) {
        flush();
        return;
      }
      buffer.push(candidate);
      if (timer != null) {
        clearTimeout(timer);
      }
      timer = setTimeout(flush, flushMs);
    },
    flush,
  };
}

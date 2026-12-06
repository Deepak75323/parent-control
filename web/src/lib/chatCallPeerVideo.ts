/**
 * Stable identity for remote MediaStream tracks.
 * Do NOT include enabled/readyState — WebRTC fires mute/unmute during brief
 * packet loss; putting those in the key remounts <video> and blinks the tile.
 */
export function peerVideoTrackIdentityKey(stream: MediaStream | null): string {
  if (!stream) {
    return '';
  }
  return stream
    .getTracks()
    .map(t => `${t.id}:${t.kind}`)
    .join('|');
}

/** Identity of video tracks only — used for video-element rebinds. */
export function peerVideoOnlyIdentityKey(stream: MediaStream | null): string {
  if (!stream) {
    return '';
  }
  return stream
    .getVideoTracks()
    .map(t => t.id)
    .join('|');
}

/** Identity of audio tracks only — used for audio-element rebinds. */
export function peerAudioOnlyIdentityKey(stream: MediaStream | null): string {
  if (!stream) {
    return '';
  }
  return stream
    .getAudioTracks()
    .map(t => t.id)
    .join('|');
}

/**
 * True when the remote is not sending usable camera pixels.
 * Covers cam toggle (enabled=false), track ended, and browser/OS block
 * (WebRTC sets track.muted while enabled stays true — that used to leave a
 * black <video> with no "Camera is off" UI).
 */
export function isRemoteCameraOff(stream: MediaStream | null): boolean {
  if (!stream) {
    return false;
  }
  const videos = stream.getVideoTracks();
  if (videos.length === 0) {
    return true;
  }
  return videos.every(
    t => !t.enabled || t.readyState === 'ended' || Boolean(t.muted),
  );
}

/**
 * Many browsers keep delivering near-black frames when the peer disables the
 * camera (track stays live / unmuted). Average luminance below this = blank.
 */
export const PEER_VIDEO_BLANK_LUMA_THRESHOLD = 12;

/** True when sampled RGB bytes are almost entirely black. */
export function isMostlyBlackImageData(
  data: ArrayLike<number>,
  threshold = PEER_VIDEO_BLANK_LUMA_THRESHOLD,
): boolean {
  if (data.length < 4) {
    return false;
  }
  let sum = 0;
  let pixels = 0;
  for (let i = 0; i + 2 < data.length; i += 4) {
    sum += data[i]! + data[i + 1]! + data[i + 2]!;
    pixels += 1;
  }
  if (pixels === 0) {
    return false;
  }
  return sum / (pixels * 3) < threshold;
}

/** Show avatar overlay only when there is nothing useful to display yet. */
export function shouldShowPeerVideoPlaceholder(args: {
  hasStream: boolean;
  cameraOff: boolean;
  hasFrame: boolean;
}): boolean {
  if (!args.hasStream) {
    return true;
  }
  if (args.cameraOff) {
    return true;
  }
  return !args.hasFrame;
}

/**
 * Combine track state + blank-frame samples. Blank frames cover the common
 * "peer cam off still paints a black <video>" case.
 */
export function shouldTreatPeerVideoAsOff(args: {
  stream: MediaStream | null;
  blankFrame: boolean;
}): boolean {
  if (isRemoteCameraOff(args.stream)) {
    return true;
  }
  return args.blankFrame;
}

/** Copy for the peer tile when video is unavailable. */
export function peerCameraOffLabel(cameraOff: boolean): string {
  return cameraOff ? 'Camera is off' : 'Waiting for video…';
}

/**
 * Assign MediaStream to a media element only when it actually changes.
 * Re-setting the same srcObject on every React re-render (mute / deafen / PiP
 * resize) blanks the frame and looks like a blink.
 */
export function assignSrcObject(
  el: HTMLMediaElement | null | undefined,
  stream: MediaStream | null,
): boolean {
  if (!el) {
    return false;
  }
  if (el.srcObject === stream) {
    return false;
  }
  el.srcObject = stream;
  return true;
}

/**
 * Keep a MediaStream that mirrors only the video tracks of `source`.
 *
 * Binding the full stream (audio+video) to <video> means mute/deafen —
 * which toggles audioTrack.enabled — can blank the video frame. Preview
 * and peer tiles must use a video-only stream so mic/deafen never touch
 * the element playing pixels.
 */
export function syncVideoOnlyStream(
  source: MediaStream | null,
  existing: MediaStream | null,
): MediaStream | null {
  if (!source) {
    return null;
  }
  const wanted = source.getVideoTracks();
  if (!existing) {
    return wanted.length > 0 ? new MediaStream(wanted) : new MediaStream();
  }
  const have = existing.getVideoTracks();
  const wantedIds = new Set(wanted.map(t => t.id));
  const haveIds = new Set(have.map(t => t.id));
  let changed = wanted.length !== have.length;
  if (!changed) {
    for (const id of wantedIds) {
      if (!haveIds.has(id)) {
        changed = true;
        break;
      }
    }
  }
  if (!changed) {
    return existing;
  }
  for (const track of have) {
    if (!wantedIds.has(track.id)) {
      existing.removeTrack(track);
    }
  }
  for (const track of wanted) {
    if (!haveIds.has(track.id)) {
      existing.addTrack(track);
    }
  }
  return existing;
}

/**
 * Keep a MediaStream that mirrors only the audio tracks of `source`.
 * Same stability rules as syncVideoOnlyStream — avoid new MediaStream()
 * on every deafen toggle (that rebinds <audio> and can glitch A/V).
 */
export function syncAudioOnlyStream(
  source: MediaStream | null,
  existing: MediaStream | null,
): MediaStream | null {
  if (!source) {
    return null;
  }
  const wanted = source.getAudioTracks();
  if (wanted.length === 0) {
    return null;
  }
  if (!existing) {
    return new MediaStream(wanted);
  }
  const have = existing.getAudioTracks();
  const wantedIds = new Set(wanted.map(t => t.id));
  const haveIds = new Set(have.map(t => t.id));
  let changed = wanted.length !== have.length;
  if (!changed) {
    for (const id of wantedIds) {
      if (!haveIds.has(id)) {
        changed = true;
        break;
      }
    }
  }
  if (!changed) {
    return existing;
  }
  for (const track of have) {
    if (!wantedIds.has(track.id)) {
      existing.removeTrack(track);
    }
  }
  for (const track of wanted) {
    if (!haveIds.has(track.id)) {
      existing.addTrack(track);
    }
  }
  return existing;
}

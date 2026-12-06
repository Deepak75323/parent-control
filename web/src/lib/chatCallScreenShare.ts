/** Helpers for replacing the outgoing Lounge-call video track with a screen share. */

export function findVideoSender(pc: RTCPeerConnection): RTCRtpSender | undefined {
  const withVideoTrack = pc.getSenders().find(sender => sender.track?.kind === 'video');
  if (withVideoTrack) {
    return withVideoTrack;
  }
  return pc
    .getTransceivers()
    .find(
      transceiver =>
        transceiver.receiver.track?.kind === 'video' ||
        transceiver.sender.track?.kind === 'video',
    )
    ?.sender;
}

/** Swap the outbound video track on every peer (null stops sending video). */
export async function replaceOutgoingVideoTrack(
  peers: Iterable<{pc: RTCPeerConnection}>,
  track: MediaStreamTrack | null,
  streamForAdd?: MediaStream | null,
): Promise<void> {
  for (const {pc} of peers) {
    const sender = findVideoSender(pc);
    if (sender) {
      await sender.replaceTrack(track);
      continue;
    }
    if (track && streamForAdd) {
      pc.addTrack(track, streamForAdd);
    }
  }
}

/** Keep audio; swap preview/outgoing video tracks on a local MediaStream. */
export function swapLocalVideoTrack(
  stream: MediaStream,
  nextVideo: MediaStreamTrack | null,
): void {
  for (const track of stream.getVideoTracks()) {
    stream.removeTrack(track);
  }
  if (nextVideo) {
    stream.addTrack(nextVideo);
  }
}

export function isScreenShareSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
}

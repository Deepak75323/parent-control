import {describe, expect, it, vi} from 'vitest';
import {
  findVideoSender,
  replaceOutgoingVideoTrack,
  swapLocalVideoTrack,
} from './chatCallScreenShare';

function fakeTrack(kind: 'audio' | 'video', id = kind): MediaStreamTrack {
  return {kind, id, stop: vi.fn()} as unknown as MediaStreamTrack;
}

describe('chatCallScreenShare', () => {
  it('finds the sender that currently has a video track', () => {
    const videoSender = {track: fakeTrack('video', 'v1')} as RTCRtpSender;
    const audioSender = {track: fakeTrack('audio', 'a1')} as RTCRtpSender;
    const pc = {
      getSenders: () => [audioSender, videoSender],
      getTransceivers: () => [],
    } as unknown as RTCPeerConnection;

    expect(findVideoSender(pc)).toBe(videoSender);
  });

  it('replaces video on existing senders and addTracks when missing', async () => {
    const replaceTrack = vi.fn(async () => undefined);
    const addTrack = vi.fn();
    const videoSender = {
      track: fakeTrack('video', 'cam'),
      replaceTrack,
    } as unknown as RTCRtpSender;
    const pcWithSender = {
      getSenders: () => [videoSender],
      getTransceivers: () => [],
      addTrack,
    } as unknown as RTCPeerConnection;
    const pcWithoutSender = {
      getSenders: () => [],
      getTransceivers: () => [],
      addTrack,
    } as unknown as RTCPeerConnection;

    const screen = fakeTrack('video', 'screen');
    const stream = {id: 'local'} as MediaStream;

    await replaceOutgoingVideoTrack(
      [{pc: pcWithSender}, {pc: pcWithoutSender}],
      screen,
      stream,
    );

    expect(replaceTrack).toHaveBeenCalledWith(screen);
    expect(addTrack).toHaveBeenCalledWith(screen, stream);
  });

  it('swaps only video tracks on the local preview stream', () => {
    const audio = fakeTrack('audio', 'mic');
    const cam = fakeTrack('video', 'cam');
    const screen = fakeTrack('video', 'screen');
    const stream = {
      getVideoTracks: vi.fn(() => [cam]),
      removeTrack: vi.fn(),
      addTrack: vi.fn(),
      getAudioTracks: () => [audio],
    } as unknown as MediaStream;

    swapLocalVideoTrack(stream, screen);

    expect(stream.removeTrack).toHaveBeenCalledWith(cam);
    expect(stream.addTrack).toHaveBeenCalledWith(screen);
  });
});

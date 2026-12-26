import {shouldStopCaptureOnDisconnect} from '../disconnectCapturePolicy';

describe('shouldStopCaptureOnDisconnect', () => {
  it('never stops capture when preserveCapture is set (connect-start soft reset)', () => {
    expect(
      shouldStopCaptureOnDisconnect({
        hadActiveStream: false,
        connecting: true,
        hasStreamType: true,
        preserveCapture: true,
      }),
    ).toBe(false);
  });

  it('does not stop capture for a soft reset with no live stream', () => {
    expect(
      shouldStopCaptureOnDisconnect({
        hadActiveStream: false,
        connecting: false,
        hasStreamType: true,
      }),
    ).toBe(false);
  });

  it('stops capture when a peer/media stream was active', () => {
    expect(
      shouldStopCaptureOnDisconnect({
        hadActiveStream: true,
        connecting: false,
        hasStreamType: true,
      }),
    ).toBe(true);
  });

  it('stops capture on mid-connect failure (connecting, no pc yet)', () => {
    expect(
      shouldStopCaptureOnDisconnect({
        hadActiveStream: false,
        connecting: true,
        hasStreamType: true,
      }),
    ).toBe(true);
  });

  it('preserveCapture wins even if a stream handle still exists', () => {
    expect(
      shouldStopCaptureOnDisconnect({
        hadActiveStream: true,
        connecting: true,
        hasStreamType: true,
        preserveCapture: true,
      }),
    ).toBe(false);
  });
});

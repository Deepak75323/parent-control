/**
 * Decide whether disconnectStream should tear down native capture / FGS.
 *
 * Mid-connect failures may have opened the camera before pc/activeMediaStream
 * exist, so `connecting` alone used to imply "stop capture". That also fired at
 * the *start* of connectChildStreamImpl (which sets connecting=true then calls
 * disconnectStream), which killed the camera FGS StreamBootstrapActivity had
 * just promoted — leaving the parent stuck on Connecting (PENDING).
 *
 * Use preserveCapture on the connect-start soft reset so pre-warmed FGS survives.
 */
export function shouldStopCaptureOnDisconnect(args: {
  hadActiveStream: boolean;
  connecting: boolean;
  hasStreamType: boolean;
  preserveCapture?: boolean;
}): boolean {
  if (args.preserveCapture) {
    return false;
  }
  if (args.hadActiveStream) {
    return true;
  }
  return args.connecting && args.hasStreamType;
}

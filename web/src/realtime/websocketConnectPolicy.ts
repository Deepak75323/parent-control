/**
 * Whether connectWebSocket should tear down and start a new STOMP client.
 * Skip when already connected or a handshake is still in flight — desktop
 * focus/visibility events used to kill hung SockJS handshakes forever.
 */
export function shouldStartNewHandshake(state: {
  connected?: boolean;
  active?: boolean;
} | null): boolean {
  if (!state) {
    return true;
  }
  if (state.connected) {
    return false;
  }
  if (state.active) {
    return false;
  }
  return true;
}

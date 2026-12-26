/**
 * Whether connectWebSocket should tear down and start a new STOMP client.
 * Skip only while the current access token is already connected or still
 * handshaking. A refreshed token must start a new client — otherwise Notes
 * stays on Connecting… after the 15-minute access token expires.
 */
export function shouldStartNewHandshake(state: {
  connected?: boolean;
  active?: boolean;
  connectToken?: string | null;
  accessToken?: string | null;
} | null): boolean {
  if (!state) {
    return true;
  }
  if (!state.accessToken) {
    return false;
  }
  if (state.connectToken && state.connectToken !== state.accessToken) {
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

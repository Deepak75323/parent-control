/** Match backend DevicePresenceScheduler.OFFLINE_THRESHOLD_MINUTES. */
export const PRESENCE_STALE_MS = 8 * 60 * 1000;

export type DevicePresenceOptions = {
  /**
   * Parent already has a live WebRTC session from this device. Media can keep
   * playing after heartbeat lastSeen ages out (especially when parent STOMP is down).
   */
  hasActiveLiveStream?: boolean;
};

export function isDevicePresentOnline(
  status?: string | null,
  lastSeenAt?: string | null,
  nowMs: number = Date.now(),
  options?: DevicePresenceOptions,
): boolean {
  const normalized = (status ?? '').toUpperCase();
  if (normalized === 'REVOKED') {
    return false;
  }

  // LIVE PiP/stream proves the child is reachable even if presence heartbeats are stale.
  if (options?.hasActiveLiveStream) {
    return true;
  }

  const lastSeenMs = lastSeenAt ? Date.parse(lastSeenAt) : Number.NaN;
  const hasLastSeen = !Number.isNaN(lastSeenMs);
  const fresh = hasLastSeen && nowMs - lastSeenMs <= PRESENCE_STALE_MS;

  if (normalized === 'ONLINE') {
    if (hasLastSeen && !fresh) {
      return false;
    }
    return true;
  }

  if (fresh) {
    return true;
  }

  return false;
}

export function deviceInitials(name: string): string {
  return name
    .split(/\s+/)
    .map(w => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

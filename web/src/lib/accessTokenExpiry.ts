const REFRESH_SKEW_MS = 30_000;

function decodeJwtPayload(token: string): {exp?: unknown} | null {
  const parts = token.split('.');
  if (parts.length < 2 || !parts[1]) {
    return null;
  }
  try {
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, '='));
    return JSON.parse(json) as {exp?: unknown};
  } catch {
    return null;
  }
}

/** True when the access JWT is expired or about to expire. Unreadable tokens are left alone. */
export function accessTokenNeedsRefresh(token: string, nowMs: number): boolean {
  const payload = decodeJwtPayload(token);
  if (!payload || typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    return false;
  }
  return payload.exp * 1000 <= nowMs + REFRESH_SKEW_MS;
}

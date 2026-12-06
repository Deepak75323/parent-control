import {ApiPaths} from '../api/paths';
import {getApiBaseUrl} from '../api/client';
import {
  isApiPayloadEncryptionConfigured,
  wrapRequestBody,
} from './apiPayloadCrypto';
import {normalizeCallUserId, sameCallUserId} from './chatCallMesh';

/**
 * After a hard reload the local call session is gone, but the server may still
 * list this user as an active participant if leave never completed. Detect that
 * ghost so the client can leave and clear "Call in progress".
 */
export function shouldSweepStaleSelfFromActiveCall(args: {
  activeCall: {id: string; participants?: ReadonlyArray<{userId: string}>} | null;
  myUserId: string | null | undefined;
  locallyJoined: boolean;
  locallyJoinedCallId: string | null | undefined;
}): boolean {
  const call = args.activeCall;
  const me = normalizeCallUserId(args.myUserId);
  if (!call || !me) {
    return false;
  }
  if (args.locallyJoined && sameCallUserId(args.locallyJoinedCallId, call.id)) {
    return false;
  }
  return (call.participants ?? []).some(p => sameCallUserId(p.userId, me));
}

/** Absolute URL for POST leave — used by unload keepalive fetch. */
export function leaveCallKeepaliveUrl(roomId: string, callId: string): string {
  return `${getApiBaseUrl()}${ApiPaths.chatRoomCallLeave(roomId, callId)}`;
}

/**
 * Best-effort leave that survives tab close / hard reload.
 * Normal axios posts are aborted on unload; fetch+keepalive is not.
 */
export function postLeaveCallKeepalive(args: {
  roomId: string;
  callId: string;
  accessToken: string | null | undefined;
  fetchImpl?: typeof fetch;
}): boolean {
  if (typeof args.fetchImpl !== 'function' && typeof fetch !== 'function') {
    return false;
  }
  const fetchFn = args.fetchImpl ?? fetch;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (args.accessToken) {
    headers.Authorization = `Bearer ${args.accessToken}`;
  }
  const bodyObj = isApiPayloadEncryptionConfigured() ? wrapRequestBody({}) : {};
  try {
    void fetchFn(leaveCallKeepaliveUrl(args.roomId, args.callId), {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyObj),
      keepalive: true,
      credentials: 'omit',
    });
    return true;
  } catch {
    return false;
  }
}

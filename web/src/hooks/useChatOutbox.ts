import {useCallback, useEffect, useRef, useState} from 'react';

/**
 * Outbox for outgoing chat text messages.
 *
 * - A message is queued instantly (shown as "Sending…") so the composer is never locked.
 * - Messages are delivered one at a time, in order.
 * - Network errors / timeouts / 5xx are retried automatically with backoff, and again as soon as
 *   the browser comes back online. Each message carries a client-generated id so the server can
 *   de-duplicate a retry whose first attempt actually succeeded.
 * - Permanent errors (4xx, e.g. muted / removed from room) stop the queue for that room and show
 *   "Not sent · Retry · Discard" instead of silently losing the text.
 *
 * The queue lives in memory only: it survives a flaky connection, not a page reload.
 */

export type OutboxStatus = 'sending' | 'waiting' | 'failed';

export interface OutboxItem {
  clientId: string;
  roomId: string;
  channelId?: string;
  replyToMessageId?: string;
  /** Already sealed/obfuscated exactly as it will be sent. */
  body: string;
  createdAt: string;
  status: OutboxStatus;
  attempts: number;
}

export type OutboxDelivered<T> = (item: OutboxItem, result: T) => void;

const MAX_AUTO_ATTEMPTS = 6;
const BACKOFF_MS = [1000, 2000, 4000, 8000, 8000, 8000];

export function isRetryableSendError(error: unknown): boolean {
  const response = (error as {response?: {status?: number}} | null)?.response;
  if (!response) {
    return true; // no response: network down, timeout, aborted
  }
  const status = response.status ?? 0;
  return status >= 500 || status === 408 || status === 429;
}

function newClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // RFC4122 v4 fallback for very old browsers.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
    const rand = (Math.random() * 16) | 0;
    return (char === 'x' ? rand : (rand & 0x3) | 0x8).toString(16);
  });
}

export function useChatOutbox<T>(options: {
  send: (item: OutboxItem) => Promise<T>;
  onDelivered: OutboxDelivered<T>;
}) {
  const [items, setItems] = useState<OutboxItem[]>([]);
  const itemsRef = useRef<OutboxItem[]>([]);
  const runningRef = useRef(false);
  const mountedRef = useRef(true);
  const wakeRef = useRef<(() => void) | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const commit = useCallback((next: OutboxItem[]) => {
    itemsRef.current = next;
    if (mountedRef.current) {
      setItems(next);
    }
  }, []);

  const patch = useCallback(
    (clientId: string, changes: Partial<OutboxItem>) => {
      commit(
        itemsRef.current.map(item => (item.clientId === clientId ? {...item, ...changes} : item)),
      );
    },
    [commit],
  );

  const sleep = useCallback(
    (ms: number) =>
      new Promise<void>(resolve => {
        const timer = window.setTimeout(done, ms);
        function done() {
          window.clearTimeout(timer);
          wakeRef.current = null;
          resolve();
        }
        wakeRef.current = done; // "online" / retry / unmount can cut the wait short
      }),
    [],
  );

  const pump = useCallback(async () => {
    if (runningRef.current) {
      return;
    }
    runningRef.current = true;
    try {
      while (mountedRef.current) {
        // First deliverable item; a failed item blocks later items of the same room (order).
        const blocked = new Set<string>();
        let next: OutboxItem | undefined;
        for (const item of itemsRef.current) {
          if (blocked.has(item.roomId)) {
            continue;
          }
          if (item.status === 'failed') {
            blocked.add(item.roomId);
            continue;
          }
          next = item;
          break;
        }
        // Items stuck behind a failed one show as "waiting".
        const waitingIds = new Set(
          itemsRef.current
            .filter(item => item.status !== 'failed' && blocked.has(item.roomId))
            .map(item => item.clientId),
        );
        if (waitingIds.size > 0) {
          commit(
            itemsRef.current.map(item =>
              waitingIds.has(item.clientId) && item.status !== 'waiting'
                ? {...item, status: 'waiting'}
                : item,
            ),
          );
        }
        if (!next) {
          return;
        }
        const current = next;
        if (current.status !== 'sending') {
          patch(current.clientId, {status: 'sending'});
        }
        try {
          const result = await optionsRef.current.send(current);
          if (!mountedRef.current) {
            return;
          }
          commit(itemsRef.current.filter(item => item.clientId !== current.clientId));
          optionsRef.current.onDelivered(current, result);
        } catch (error) {
          if (!mountedRef.current) {
            return;
          }
          const attempts = current.attempts + 1;
          if (isRetryableSendError(error) && attempts < MAX_AUTO_ATTEMPTS) {
            patch(current.clientId, {attempts, status: 'sending'});
            await sleep(BACKOFF_MS[Math.min(attempts - 1, BACKOFF_MS.length - 1)]);
          } else {
            patch(current.clientId, {attempts, status: 'failed'});
          }
        }
      }
    } finally {
      runningRef.current = false;
    }
  }, [commit, patch, sleep]);

  const enqueue = useCallback(
    (input: Omit<OutboxItem, 'clientId' | 'createdAt' | 'status' | 'attempts'>): string => {
      const clientId = newClientId();
      commit([
        ...itemsRef.current,
        {
          ...input,
          clientId,
          createdAt: new Date().toISOString(),
          status: 'sending',
          attempts: 0,
        },
      ]);
      void pump();
      return clientId;
    },
    [commit, pump],
  );

  const retry = useCallback(
    (clientId: string) => {
      patch(clientId, {status: 'sending', attempts: 0});
      wakeRef.current?.();
      void pump();
    },
    [patch, pump],
  );

  const discard = useCallback(
    (clientId: string) => {
      commit(itemsRef.current.filter(item => item.clientId !== clientId));
      void pump();
    },
    [commit, pump],
  );

  useEffect(() => {
    mountedRef.current = true;
    const onOnline = () => {
      // Connection is back: give failed network errors another go and skip any backoff wait.
      commit(
        itemsRef.current.map(item =>
          item.status === 'failed' ? {...item, status: 'sending', attempts: 0} : item,
        ),
      );
      wakeRef.current?.();
      void pump();
    };
    window.addEventListener('online', onOnline);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('online', onOnline);
      wakeRef.current?.();
    };
  }, [commit, pump]);

  return {items, enqueue, retry, discard};
}

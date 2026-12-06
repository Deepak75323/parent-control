import {useCallback, useEffect, useRef, useState} from 'react';

/**
 * Concurrent outbox for outgoing chat text messages.
 *
 * - Enqueue is instant ("Sending…"); the composer is never locked by a send.
 * - Up to MAX_CONCURRENT_SENDS items send in parallel — one slow/failed message does
 *   not block later messages (async queue, not a single-flight lock).
 * - Network / 5xx / timeout errors retry with per-item backoff; `online` wakes retries.
 * - Permanent 4xx fails that item only (Retry / Discard); siblings keep sending.
 * - clientId is the server idempotency key.
 *
 * In-memory only: survives a flaky connection, not a full page reload.
 */

export type OutboxStatus = 'sending' | 'waiting' | 'failed';

export interface OutboxItem {
  clientId: string;
  roomId: string;
  channelId?: string;
  replyToMessageId?: string;
  /** Already sealed/obfuscated exactly as it will be sent. */
  body: string;
  /** Optional plaintext for optimistic UI (never sent on the wire). */
  displayBody?: string;
  createdAt: string;
  status: OutboxStatus;
  attempts: number;
}

export type OutboxDelivered<T> = (item: OutboxItem, result: T) => void;

const MAX_AUTO_ATTEMPTS = 6;
const BACKOFF_MS = [1000, 2000, 4000, 8000, 8000, 8000];
/** Cap parallel HTTP sends so we don't stampede a recovering network. */
export const MAX_CONCURRENT_SENDS = 3;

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
  const inFlightRef = useRef(new Set<string>());
  const mountedRef = useRef(true);
  const wakeByIdRef = useRef(new Map<string, () => void>());
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const pumpRef = useRef<() => void>(() => undefined);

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

  const sleepFor = useCallback((clientId: string, ms: number) => {
    return new Promise<void>(resolve => {
      const timer = window.setTimeout(done, ms);
      function done() {
        window.clearTimeout(timer);
        wakeByIdRef.current.delete(clientId);
        resolve();
      }
      wakeByIdRef.current.set(clientId, done);
    });
  }, []);

  const processItem = useCallback(
    async (clientId: string) => {
      if (inFlightRef.current.has(clientId)) {
        return;
      }
      inFlightRef.current.add(clientId);
      try {
        while (mountedRef.current) {
          const current = itemsRef.current.find(item => item.clientId === clientId);
          if (!current || current.status === 'failed') {
            return;
          }
          if (current.status !== 'sending') {
            patch(clientId, {status: 'sending'});
          }
          try {
            const result = await optionsRef.current.send(current);
            if (!mountedRef.current) {
              return;
            }
            commit(itemsRef.current.filter(item => item.clientId !== clientId));
            optionsRef.current.onDelivered(current, result);
            return;
          } catch (error) {
            if (!mountedRef.current) {
              return;
            }
            const latest = itemsRef.current.find(item => item.clientId === clientId);
            if (!latest) {
              return;
            }
            const attempts = latest.attempts + 1;
            if (isRetryableSendError(error) && attempts < MAX_AUTO_ATTEMPTS) {
              patch(clientId, {attempts, status: 'waiting'});
              await sleepFor(clientId, BACKOFF_MS[Math.min(attempts - 1, BACKOFF_MS.length - 1)]);
              continue;
            }
            patch(clientId, {attempts, status: 'failed'});
            return;
          }
        }
      } finally {
        inFlightRef.current.delete(clientId);
        pumpRef.current();
      }
    },
    [commit, patch, sleepFor],
  );

  const pump = useCallback(() => {
    if (!mountedRef.current) {
      return;
    }
    for (const item of itemsRef.current) {
      if (inFlightRef.current.size >= MAX_CONCURRENT_SENDS) {
        break;
      }
      if (item.status === 'failed' || inFlightRef.current.has(item.clientId)) {
        continue;
      }
      void processItem(item.clientId);
    }
  }, [processItem]);

  pumpRef.current = pump;

  const enqueue = useCallback(
    (
      input: Omit<OutboxItem, 'clientId' | 'createdAt' | 'status' | 'attempts'>,
    ): string => {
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
      pump();
      return clientId;
    },
    [commit, pump],
  );

  const retry = useCallback(
    (clientId: string) => {
      patch(clientId, {status: 'sending', attempts: 0});
      wakeByIdRef.current.get(clientId)?.();
      pump();
    },
    [patch, pump],
  );

  const discard = useCallback(
    (clientId: string) => {
      wakeByIdRef.current.get(clientId)?.();
      wakeByIdRef.current.delete(clientId);
      inFlightRef.current.delete(clientId);
      commit(itemsRef.current.filter(item => item.clientId !== clientId));
      pump();
    },
    [commit, pump],
  );

  useEffect(() => {
    mountedRef.current = true;
    const onOnline = () => {
      commit(
        itemsRef.current.map(item =>
          item.status === 'failed' || item.status === 'waiting'
            ? {...item, status: 'sending' as const, attempts: 0}
            : item,
        ),
      );
      for (const wake of wakeByIdRef.current.values()) {
        wake();
      }
      pump();
    };
    window.addEventListener('online', onOnline);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('online', onOnline);
      for (const wake of wakeByIdRef.current.values()) {
        wake();
      }
      wakeByIdRef.current.clear();
    };
  }, [commit, pump]);

  return {items, enqueue, retry, discard};
}

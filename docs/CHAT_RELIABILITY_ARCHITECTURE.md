# Chat reliability under device/streaming load

## Problem
Chat sends became slow or failed while a parent was also accessing a child device. Chat, WebRTC
signaling, device commands and telemetry all share the same Tomcat threads, the same Hikari DB
pool (30) and the same STOMP outbound pool. The web client also locked the composer while one
message was in flight (30 s timeout) and had no retry/queue.

## Decision: bulkhead isolation + idempotent outbox
Pattern: **bulkheads** (isolate resource pools per traffic class) combined with a
**client outbox + idempotency key** (reliable at-least-once delivery, exactly-once effect).
A separate chat microservice was rejected for now: the isolation needed is achievable inside the
monolith without new infrastructure; revisit when chat needs independent scaling.

| Layer | Change |
|-------|--------|
| HTTP / DB | `TrafficBulkheadFilter` caps concurrent stream (10) and device (12) requests; excess waits 250 ms then gets `503 + Retry-After`. Chat/auth are never limited, so >= 8 of 30 DB connections stay free for them. |
| Chat fan-out | Realtime publish runs **after commit** on the dedicated `ChatFanoutExecutor` (bounded, caller-runs on saturation) instead of inside the DB transaction on the request thread. |
| STOMP | Channel pools now use core == max. Previously core 4 + a 4096/8192 queue meant the pool never grew and stream frames queued ahead of chat events. |
| Idempotency | `clientMessageId` (unique per sender, partial unique index `V60`) makes retries safe. |
| Web client | `useChatOutbox`: instant "Sending…", **concurrent** delivery (up to 3 in flight — one stuck send never blocks others), per-item retry with backoff and on `online`, "Not sent · Retry · Discard" for permanent errors. 15 s request timeout. Optimistic plaintext via `displayBody`. |

## Tuning (env vars)
`BULKHEAD_ENABLED`, `BULKHEAD_STREAM_MAX`, `BULKHEAD_DEVICE_MAX`, `BULKHEAD_*_WAIT_MS`,
`CHAT_FANOUT_MAX`, `CHAT_FANOUT_QUEUE`, `STOMP_OUTBOUND_MAX_POOL`, `DB_POOL_MAX`.
Rule: `stream + device max-concurrent` must stay well below `DB_POOL_MAX`.

## Metrics
`pcp.bulkhead.in_flight{class}` and `pcp.bulkhead.shed{class}` (Micrometer/Prometheus). A rising
`shed` counter during streaming means the limits or the server size need raising.

## Known limits
- Clients of device/stream endpoints must retry on 503 (the child/parent apps were not changed).
- The web outbox is in-memory (lost on page reload) and covers text messages only.

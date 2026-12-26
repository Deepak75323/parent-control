import {describe, expect, it} from 'vitest';
import type {ChatMessageItem} from '../types/api';
import {mergeRoomThreadMessages, retainLiveMessagesAfterApiSync} from './chatThreadMerge';

function note(partial: Partial<ChatMessageItem> & Pick<ChatMessageItem, 'id' | 'createdAt'>): ChatMessageItem {
  return {
    roomId: 'room-1',
    channelId: 'ch-1',
    senderUserId: 'user-2',
    senderLabel: 'Sam',
    body: 'hello',
    ...partial,
  };
}

describe('mergeRoomThreadMessages', () => {
  it('shows a live note that arrived after the API snapshot even if the browser clock is ahead', () => {
    const apiMessages = [note({id: 'old', createdAt: '2026-12-26T10:00:00.000Z'})];
    const liveChatMessages = [
      note({id: 'old', createdAt: '2026-12-26T10:00:00.000Z'}),
      note({id: 'new', createdAt: '2026-12-26T10:00:05.000Z', body: 'just sent'}),
    ];

    const merged = mergeRoomThreadMessages({
      roomId: 'room-1',
      channelId: 'ch-1',
      apiMessages,
      liveChatMessages,
      snapshotReady: true,
      // Browser clock is 10s ahead of the server createdAt.
      loadedAtMs: Date.parse('2026-12-26T10:00:15.000Z'),
      deletedChatMessageIds: {},
      showDeletedMessages: false,
      viewerIsRoomOwner: false,
      nowMs: Date.parse('2026-12-26T10:00:15.000Z'),
    });

    expect(merged.map(message => message.id)).toEqual(['old', 'new']);
  });

  it('does not revive a live note older than the API snapshot when the API omitted it', () => {
    const apiMessages = [note({id: 'kept', createdAt: '2026-12-26T10:00:10.000Z'})];
    const liveChatMessages = [
      note({id: 'stale', createdAt: '2026-12-26T10:00:00.000Z'}),
      note({id: 'kept', createdAt: '2026-12-26T10:00:10.000Z'}),
    ];

    const merged = mergeRoomThreadMessages({
      roomId: 'room-1',
      channelId: 'ch-1',
      apiMessages,
      liveChatMessages,
      snapshotReady: true,
      loadedAtMs: Date.parse('2026-12-26T10:00:20.000Z'),
      deletedChatMessageIds: {},
      showDeletedMessages: false,
      viewerIsRoomOwner: false,
      nowMs: Date.parse('2026-12-26T10:00:20.000Z'),
    });

    expect(merged.map(message => message.id)).toEqual(['kept']);
  });
});

describe('retainLiveMessagesAfterApiSync', () => {
  it('keeps a live note that arrived while the API list was in flight', () => {
    const previousLive = [
      note({id: 'old', createdAt: '2026-12-26T10:00:00.000Z'}),
      note({id: 'inflight', createdAt: '2026-12-26T10:00:05.000Z'}),
    ];
    const apiSnapshot = [note({id: 'old', createdAt: '2026-12-26T10:00:00.000Z'})];

    const next = retainLiveMessagesAfterApiSync('room-1', previousLive, apiSnapshot);

    expect(next.map(message => message.id)).toEqual(['old', 'inflight']);
  });
});

import type {ChatMessageItem} from '../types/api';
import {isHiddenByChatClearWatermark} from './chatClearWatermark';
import {mergeChatUnreadFlag} from './chatUnreadMerge';
import {messageForOwnerDeletedView} from './ownerDeletedMessages';

export type MergeRoomThreadOptions = {
  roomId: string;
  channelId?: string | null;
  apiMessages: ChatMessageItem[];
  liveChatMessages: ChatMessageItem[];
  snapshotReady: boolean;
  /** Kept for callers that still record when the API snapshot finished. */
  loadedAtMs?: number;
  deletedChatMessageIds: Record<string, boolean>;
  showDeletedMessages: boolean;
  viewerIsRoomOwner: boolean;
  nowMs: number;
  globalClearedAtMs?: number;
  personalClearedAtMs?: number;
};

function inSelectedChannel(message: ChatMessageItem, channelId?: string | null): boolean {
  return !(channelId && message.channelId && message.channelId !== channelId);
}

function visibleNote(
  message: ChatMessageItem,
  options: MergeRoomThreadOptions,
): ChatMessageItem | null {
  const visible = messageForOwnerDeletedView(message, {
    removedForEveryone: Boolean(options.deletedChatMessageIds[message.id]),
    showDeleted: options.showDeletedMessages,
    viewerIsRoomOwner: options.viewerIsRoomOwner,
    nowMs: options.nowMs,
  });
  if (!visible) {
    return null;
  }
  const createdMs = new Date(visible.createdAt).getTime();
  if (
    isHiddenByChatClearWatermark({
      createdMs,
      globalClearedAtMs: options.globalClearedAtMs,
      personalClearedAtMs: options.personalClearedAtMs,
      ownerDeletedView: options.showDeletedMessages && options.viewerIsRoomOwner,
    })
  ) {
    return null;
  }
  return visible;
}

function newestCreatedMs(messages: ChatMessageItem[]): number {
  let newest = 0;
  for (const message of messages) {
    const createdMs = new Date(message.createdAt).getTime();
    if (Number.isFinite(createdMs) && createdMs > newest) {
      newest = createdMs;
    }
  }
  return newest;
}

/**
 * Merge REST notes with live websocket notes for the open room.
 * Live notes newer than the API snapshot stay visible even when the browser
 * clock is ahead of the server createdAt.
 */
export function mergeRoomThreadMessages(options: MergeRoomThreadOptions): ChatMessageItem[] {
  const byId = new Map<string, ChatMessageItem>();
  const snapshotMessages: ChatMessageItem[] = [];

  for (const message of options.apiMessages) {
    if (message.roomId !== options.roomId || !inSelectedChannel(message, options.channelId)) {
      continue;
    }
    const visible = visibleNote(message, options);
    if (!visible) {
      continue;
    }
    byId.set(visible.id, visible);
    snapshotMessages.push(visible);
  }

  const snapshotNewestMs = newestCreatedMs(snapshotMessages);

  if (options.snapshotReady) {
    for (const message of options.liveChatMessages) {
      if (message.roomId !== options.roomId || !inSelectedChannel(message, options.channelId)) {
        continue;
      }
      const visible = visibleNote(message, options);
      if (!visible) {
        continue;
      }
      const createdMs = new Date(visible.createdAt).getTime();
      if (!byId.has(visible.id) && snapshotNewestMs > 0 && createdMs < snapshotNewestMs) {
        continue;
      }
      const existing = byId.get(visible.id);
      byId.set(
        visible.id,
        existing
          ? {
              ...existing,
              ...visible,
              deleted: Boolean(existing.deleted || visible.deleted),
              unread: mergeChatUnreadFlag(existing.unread, visible.unread),
            }
          : visible,
      );
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}

export function retainLiveMessagesAfterApiSync(
  roomId: string,
  previousLive: ChatMessageItem[],
  apiSnapshot: ChatMessageItem[],
): ChatMessageItem[] {
  const apiIds = new Set(apiSnapshot.map(message => message.id));
  const snapshotNewestMs = newestCreatedMs(apiSnapshot);
  const others = previousLive.filter(message => message.roomId !== roomId);
  const inflight = previousLive.filter(message => {
    if (message.roomId !== roomId || apiIds.has(message.id)) {
      return false;
    }
    const createdMs = new Date(message.createdAt).getTime();
    return snapshotNewestMs === 0 || createdMs >= snapshotNewestMs;
  });
  return [...others, ...apiSnapshot, ...inflight];
}

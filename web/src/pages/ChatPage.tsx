import {Fragment, type FormEvent, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';
import {useLocation, useNavigate, useSearchParams} from 'react-router-dom';
import axios from 'axios';
import {
  chatApi,
  deletedMessagesPinApi,
  friendsApi,
  type FriendRequestItem,
  type FriendSummaryItem,
} from '../api/services';
import {useAuthStore} from '../auth/authStore';
import {decodeChatMessagePlaintext} from '../lib/chatMessageObfuscation';
import {
  decryptChatBody,
  isEncryptedChatBody,
} from '../lib/chatMessageCrypto';
import {
  clearChatDecryptSession,
  encodeOutgoingChatBody,
  ensureChatEncryptSession,
  getChatDecryptKey,
  lockedChatBodyDisplay,
  openChatDecryptSession,
  outgoingBodyLeaksDecryptCode,
} from '../lib/chatDecryptSession';
import {setChatViewUnlocked} from '../lib/chatViewUnlock';
import {isChatDarkMode, setChatDarkMode, subscribeChatDarkMode} from '../lib/chatDarkMode';
import {openChatPip} from '../livestream/meetPipWindow';
import {isMobilePipViewport} from '../livestream/pipLayout';
import {isHiddenByChatClearWatermark} from '../lib/chatClearWatermark';
import {
  isShowDeletedMessagesForOwner,
  messageForOwnerDeletedView,
  setShowDeletedMessagesForOwner,
  subscribeShowDeletedMessagesForOwner,
} from '../lib/ownerDeletedMessages';
import {deletedNoticeTombstone, deletedNoticeVisibleUntil, withDeletedNoticeRead} from '../lib/deletedNotice';
import {groupMessagesByDate} from '../lib/chatMessageGrouping';
import {resolveOwnSenderUserId, withResolvedOwnership} from '../lib/chatMessageOwnership';
import {withMonotonicReceiptStatuses} from '../lib/chatReceiptMonotonic';
import {receiptStatusForViewer} from '../lib/chatReceiptPrivacy';
import {
  advanceReadCursor,
  isAfterReadCursor,
  mergeChatUnreadFlag,
  previousMessageId,
  unreadAfterCursor,
} from '../lib/chatUnreadMerge';
import {resolveChatDisplayNickname} from '../lib/chatDisplayNickname';
import {shouldSweepStaleSelfFromActiveCall} from '../lib/chatCallLeaveKeepalive';
import {formatChatTypingLine} from '../lib/chatTypingLabel';
import {CHAT_MESSAGE_BODY_MAX} from '../lib/chatMessageLimits';
import {chatMessageTooLongAfterSealingError} from '../lib/chatMessageSealedLength';
import {formatPartnerPresenceLabel} from '../lib/parentPresence';
import {isChatDmsEnabled, isChatFriendsEnabled} from '../lib/chatFriendsFeature';
import {acceptChatMediaFiles} from '../lib/chatMediaUpload';
import {useRealtimeStore} from '../realtime/realtimeStore';
import {ChatMessageMedia} from '../components/ChatMessageMedia';
import {ChatVoiceNotePlayer} from '../components/chat/ChatVoiceNotePlayer';
import {DeletedMessagesPinUnlockDialog} from '../components/DeletedMessagesPinUnlockDialog';
import {ChatInviteBar} from '../components/chat/ChatInviteBar';
import {ChatFileDropZone} from '../components/chat/ChatFileDropZone';
import {ChatHeader} from '../components/chat/ChatHeader';
import {NotesServerIcon} from '../components/chat/NotesServerIcon';
import {ChatRoomsPanel, isDirectStyleRoom} from '../components/chat/ChatRoomsPanel';
import {
  defaultTextChannel,
  defaultVoiceChannel,
} from '../lib/chatChannelNav';
import {ConnectParentModal} from '../components/chat/ConnectParentModal';
import {ChatDecryptPinDialog, type ChatDecryptDialogMode} from '../components/chat/ChatDecryptPinDialog';
import {
  shouldAutoOpenDecryptSetup,
} from '../lib/chatDecryptPromptPolicy';
import {ChatMembersManageDialog} from '../components/chat/ChatMembersManageDialog';
import {ChatWorkspaceLayout} from '../components/chat/ChatWorkspaceLayout';
import {useChatCallSessionStore} from '../realtime/chatCallSessionStore';
import {
  canClearHistoryForEveryone,
  canDeleteNoteForEveryone,
  canManageMembers,
  canPurgeDeletedNoteFromReview,
  type ChatMemberRole,
} from '../lib/chatMemberPermissions';
import {useChatWorkspaceLayout} from '../hooks/useChatWorkspaceLayout';
import {useConfirmDialog} from '../hooks/useConfirmDialog';
import {DateSeparator} from '../components/chat/DateSeparator';
import {UnreadSeparator} from '../components/chat/UnreadSeparator';
import {EmptyChatState} from '../components/chat/EmptyChatState';
import {MessageBubble} from '../components/chat/MessageBubble';
import {useChatOutbox} from '../hooks/useChatOutbox';
import {LearningChallengeCard} from '../components/chat/LearningChallengeCard';
import {ComposerReplyBar} from '../components/chat/ChatMessageReplyQuote';
import {EditMessageComposer, MessageComposer} from '../components/chat/MessageComposer';
import {collectMentionTokens} from '../lib/chatMentions';
import {
  learningChallengeSeed,
  pickLearningQuestion,
} from '../lib/learningQuestions';
import {ensureDailyLearningPool} from '../lib/learningQuestionPool';
import {
  assignNotebookParentColors,
  notebookParentColorForUser,
} from '../lib/notebookParentColors';
import {replyPreviewFromMessage} from '../lib/chatReplyPreview';
import {
  flashChatMessageHighlight,
  scrollChatMessageIntoView,
} from '../lib/chatScrollToMessage';
import {ChatMessageText} from '../components/chat/ChatMessageText';
import {userIdFromAccessToken} from '../lib/jwtSubject';
import type {ChatCallItem, ChatInviteItem, ChatMemberItem, ChatMessageItem, ChatRoomSummary} from '../types/api';

export function ChatPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const roomFromQuery = searchParams.get('room');
  const workspace = useChatWorkspaceLayout();
  const profile = useAuthStore(s => s.profile);
  const email = useAuthStore(s => s.email);
  const accessToken = useAuthStore(s => s.accessToken);
  // Prefer JWT sub — matches call participant userIds; profile.userId can be stale in old sessions.
  const myUserId = userIdFromAccessToken(accessToken) ?? profile?.userId ?? undefined;
  const [rooms, setRooms] = useState<ChatRoomSummary[]>([]);
  const [invites, setInvites] = useState<ChatInviteItem[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequestItem[]>([]);
  const [friends, setFriends] = useState<FriendSummaryItem[]>([]);
  const chatFriendsEnabled = isChatFriendsEnabled();
  const chatDmsEnabled = isChatDmsEnabled();
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [apiMessages, setApiMessages] = useState<ChatMessageItem[]>([]);
  const [messagesLoadedAt, setMessagesLoadedAt] = useState<Record<string, number>>({});
  const [draft, setDraft] = useState('');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [pendingPreviewUrls, setPendingPreviewUrls] = useState<string[]>([]);
  const [newRoomName, setNewRoomName] = useState('');
  const [inviteIdentifier, setInviteIdentifier] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [replyingTo, setReplyingTo] = useState<ChatMessageItem | null>(null);
  // Outgoing text messages: queued instantly, retried automatically, never lock the composer.
  const outbox = useChatOutbox<ChatMessageItem | undefined>({
    send: async item => {
      const {data} = await chatApi.sendMessage(
        item.roomId,
        item.body,
        item.replyToMessageId,
        item.channelId,
        item.clientId,
      );
      return data.data;
    },
    onDelivered: (_item, delivered) => {
      if (delivered) {
        setApiMessages(prev =>
          prev.some(message => message.id === delivered.id) ? prev : [...prev, delivered],
        );
      }
    },
  });
  const [roomMembers, setRoomMembers] = useState<ChatMemberItem[]>([]);
  const [membersDialogOpen, setMembersDialogOpen] = useState(false);
  const [activeCall, setActiveCall] = useState<ChatCallItem | null>(null);
  const callSessionCall = useChatCallSessionStore(s => s.call);
  const callSessionJoined = useChatCallSessionStore(s => s.joined);
  const callSessionRoomId = useChatCallSessionStore(s => s.roomId);
  const callSessionCallId = useChatCallSessionStore(s => s.call?.id);
  const callSessionMinimized = useChatCallSessionStore(s => s.minimized);
  const callSessionChannelId = useChatCallSessionStore(s => s.call?.channelId);
  const joinCallSession = useChatCallSessionStore(s => s.join);
  const leaveCallSession = useChatCallSessionStore(s => s.leaveLocal);
  const setCallSessionMinimized = useChatCallSessionStore(s => s.setMinimized);
  const patchCallSession = useChatCallSessionStore(s => s.patchCall);
  const setCallSessionMembers = useChatCallSessionStore(s => s.setMembers);
  const setCallSessionChannelName = useChatCallSessionStore(s => s.setChannelName);
  const setCallSessionCanEnd = useChatCallSessionStore(s => s.setCanEnd);
  /** Joined to a call in the currently selected room (media owned by GlobalChatCallHost). */
  const inCall = callSessionJoined && callSessionRoomId === selectedRoomId;
  const callMinimized = !inCall || callSessionMinimized;
  const [connectParentOpen, setConnectParentOpen] = useState(false);
  const [connectParentError, setConnectParentError] = useState<string | null>(null);
  const [showInvite, setShowInvite] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  /** Bumps when the daily open-API learning pool loads so bubbles refresh. */
  const [learningPoolVersion, setLearningPoolVersion] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const pendingScrollMessageIdRef = useRef<string | null>(null);
  const highlightClearRef = useRef<(() => void) | null>(null);
  const composerFileInputRef = useRef<HTMLInputElement>(null);
  const composerTextareaRef = useRef<HTMLTextAreaElement>(null);
  const initialRoomLoadRef = useRef(true);
  const messagesLoadGenRef = useRef(0);
  const initialScrollDoneRef = useRef<string | null>(null);
  const roomsDrawerDismissedRef = useRef(false);
  const [atBottom, setAtBottom] = useState(true);
  const {confirm, alert, dialog: confirmDialog} = useConfirmDialog(busy);

  const ownDisplayName = useMemo(
    () =>
      resolveChatDisplayNickname(
        profile?.chatNickname,
        email ?? `${profile?.firstName ?? ''} ${profile?.lastName ?? ''}`.trim(),
      ),
    [profile, email],
  );
  const ownSeed = profile?.id ?? email ?? 'self';

  const chatCallEvent = useRealtimeStore(s => s.chatCallEvent);
  const chatCallEpoch = useRealtimeStore(s => s.chatCallEpoch);
  const chatRoomsEpoch = useRealtimeStore(s => s.chatRoomsEpoch);
  const markChatRoomRemoved = useRealtimeStore(s => s.markChatRoomRemoved);
  const unmarkChatRoomRemoved = useRealtimeStore(s => s.unmarkChatRoomRemoved);
  const pruneLiveChatMessages = useRealtimeStore(s => s.pruneLiveChatMessages);
  const clearLiveChatMessagesForRoom = useRealtimeStore(s => s.clearLiveChatMessagesForRoom);
  const clearPersonalChatForRoom = useRealtimeStore(s => s.clearPersonalChatForRoom);
  const syncPersonalChatClearedAt = useRealtimeStore(s => s.syncPersonalChatClearedAt);
  const syncLiveChatMessagesFromApi = useRealtimeStore(s => s.syncLiveChatMessagesFromApi);
  const chatInvitesEpoch = useRealtimeStore(s => s.chatInvitesEpoch);
  const friendsEpoch = useRealtimeStore(s => s.friendsEpoch);
  const liveChatMessages = useRealtimeStore(s => s.liveChatMessages);
  const deletedChatMessageIds = useRealtimeStore(s => s.deletedChatMessageIds);
  const chatClearedEpoch = useRealtimeStore(s => s.chatClearedEpoch);
  const chatClearedAt = useRealtimeStore(s => s.chatClearedAt);
  const personalChatClearedAt = useRealtimeStore(s => s.personalChatClearedAt);
  const removeLiveChatMessage = useRealtimeStore(s => s.removeLiveChatMessage);
  const receiptPatches = useRealtimeStore(s => s.receiptPatches);
  const reactionPatches = useRealtimeStore(s => s.reactionPatches);
  const chatTypingByRoom = useRealtimeStore(s => s.chatTypingByRoom);
  const partnerPresenceByRoom = useRealtimeStore(s => s.partnerPresenceByRoom);
  const memberPresenceByRoom = useRealtimeStore(s => s.memberPresenceByRoom);
  const pruneExpiredChatTyping = useRealtimeStore(s => s.pruneExpiredChatTyping);
  const clearChatTypingForRoom = useRealtimeStore(s => s.clearChatTypingForRoom);
  const [presenceNowMs, setPresenceNowMs] = useState(() => Date.now());
  const deliveredMarkedRef = useRef<Set<string>>(new Set());
  const lastReadMarkedRef = useRef<string | null>(null);
  const catchUpReadRef = useRef<() => void>(() => undefined);
  const readMarkEpochRef = useRef(0);
  /** Block auto mark-read until the user scrolls (keeps unread divider visible). */
  const suppressMarkReadRef = useRef(false);
  const typingIdleTimerRef = useRef<number | null>(null);
  const typingActiveRef = useRef(false);
  const lastTypingPulseAtRef = useRef(0);
  /** WhatsApp read cursor — source of truth for unread UI. */
  const [lastReadMessageId, setLastReadMessageId] = useState<string | null>(null);
  const lastReadMessageIdRef = useRef<string | null>(null);
  /** Frozen divider while suppress is on so short chats still show the line. */
  const [unreadDivider, setUnreadDivider] = useState<{
    firstId: string;
    count: number;
  } | null>(null);
  /** Owner-only view: decode obfuscated bodies while this room stays open. */
  const [chatDecrypted, setChatDecrypted] = useState(false);
  useEffect(() => {
    setChatViewUnlocked(chatDecrypted);
  }, [chatDecrypted]);
  useEffect(() => () => setChatViewUnlocked(false), []);
  useEffect(() => {
    const onLock = (event: Event) => {
      const next = Boolean((event as CustomEvent<boolean>).detail);
      setChatDecrypted(next);
    };
    window.addEventListener('pcp-chat-view-lock', onLock);
    return () => window.removeEventListener('pcp-chat-view-lock', onLock);
  }, []);
  const [revealedBodies, setRevealedBodies] = useState<Record<string, string>>({});
  const [decryptPinOpen, setDecryptPinOpen] = useState(false);
  const [decryptPinError, setDecryptPinError] = useState<string | null>(null);
  const [decryptDialogMode, setDecryptDialogMode] = useState<ChatDecryptDialogMode>('unlock');
  const [cryptoSalt, setCryptoSalt] = useState<string | null>(null);
  const [showDeletedMessages, setShowDeletedMessages] = useState(isShowDeletedMessagesForOwner);
  const [deletedPinDialogOpen, setDeletedPinDialogOpen] = useState(false);
  const chatDark = useSyncExternalStore(subscribeChatDarkMode, isChatDarkMode, () => false);
  useEffect(
    () =>
      subscribeShowDeletedMessagesForOwner(() => {
        setShowDeletedMessages(isShowDeletedMessagesForOwner());
      }),
    [],
  );

  const setReadCursor = (messageId: string | null) => {
    lastReadMessageIdRef.current = messageId;
    setLastReadMessageId(messageId);
  };

  const selectedRoom = useMemo(
    () => rooms.find(room => room.id === selectedRoomId) ?? null,
    [rooms, selectedRoomId],
  );
  const includeDeletedRef = useRef(false);
  includeDeletedRef.current = showDeletedMessages && Boolean(selectedRoom?.owner);
  const selectedRoomDisplay = useMemo(() => {
    if (!selectedRoom || !isDirectStyleRoom(selectedRoom)) {
      return selectedRoom;
    }
    const friend = friends.find(entry => entry.dmRoomId === selectedRoom.id);
    if (!friend) {
      return selectedRoom;
    }
    return {
      ...selectedRoom,
      name: friend.nickname || friend.label || selectedRoom.name,
    };
  }, [selectedRoom, friends]);
  const selectedChannel = useMemo(
    () => selectedRoom?.channels?.find(channel => channel.id === selectedChannelId) ?? null,
    [selectedRoom, selectedChannelId],
  );

  useEffect(() => {
    if (!selectedRoomId || !selectedRoom) {
      return;
    }
    if (selectedChannelId && selectedRoom.channels?.some(c => c.id === selectedChannelId)) {
      return;
    }
    const fallback = defaultTextChannel(selectedRoom)?.id ?? null;
    if (fallback && fallback !== selectedChannelId) {
      setSelectedChannelId(fallback);
    }
  }, [selectedRoomId, selectedRoom, selectedChannelId]);

  useEffect(() => {
    if (!notice) {
      return;
    }
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const myRole: ChatMemberRole =
    selectedRoom?.myRole ?? (selectedRoom?.owner ? 'OWNER' : 'MEMBER');
  const canDecryptSelected = Boolean(selectedRoom?.canDecrypt || selectedRoom?.owner);
  const isMutedInRoom = Boolean(selectedRoom?.muted);

  const sweptStaleCallIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setChatDecrypted(false);
    clearChatDecryptSession();
    setRevealedBodies({});
    setDecryptPinOpen(false);
    setDecryptPinError(null);
    setCryptoSalt(null);
    // Do not leave the call when switching rooms — Discord-style: stay connected.
    setActiveCall(null);
    sweptStaleCallIdsRef.current.clear();
    if (!selectedRoomId) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const {data} = await chatApi.getActiveCall(selectedRoomId);
        if (!cancelled) {
          setActiveCall(data.data ?? null);
        }
      } catch {
        if (!cancelled) {
          setActiveCall(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedRoomId]);

  // Hard reload drops local media; leave often never reaches the server.
  // If we are still listed as a participant without a local session, leave once.
  useEffect(() => {
    if (!selectedRoomId || !activeCall) {
      return;
    }
    if (
      !shouldSweepStaleSelfFromActiveCall({
        activeCall,
        myUserId,
        locallyJoined: callSessionJoined,
        locallyJoinedCallId: callSessionCallId,
      })
    ) {
      return;
    }
    if (sweptStaleCallIdsRef.current.has(activeCall.id)) {
      return;
    }
    sweptStaleCallIdsRef.current.add(activeCall.id);
    const roomId = selectedRoomId;
    const callId = activeCall.id;
    let cancelled = false;
    void (async () => {
      try {
        await chatApi.leaveCall(roomId, callId);
      } catch {
        /* best effort */
      }
      if (cancelled) {
        return;
      }
      try {
        const {data} = await chatApi.getActiveCall(roomId);
        if (!cancelled) {
          setActiveCall(data.data ?? null);
        }
      } catch {
        if (!cancelled) {
          setActiveCall(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedRoomId, activeCall, myUserId, callSessionJoined, callSessionCallId]);

  // Daily learning pool: show defaults/cache instantly, refresh in background.
  useEffect(() => {
    let cancelled = false;
    const bump = () => {
      if (!cancelled) {
        setLearningPoolVersion(v => v + 1);
      }
    };
    void ensureDailyLearningPool(new Date(), {onPoolUpdated: bump});
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-prompt only for first-time decrypt code setup — never for unlock on every visit.
  // Restore encrypt key from remembered passphrase so send works while view stays locked.
  useEffect(() => {
    if (!selectedRoomId || !canDecryptSelected) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const {data} = await chatApi.decryptStatus();
        if (cancelled) {
          return;
        }
        const configured = Boolean(data.data?.configured);
        const salt = data.data?.cryptoSalt ?? null;
        setCryptoSalt(salt);
        if (shouldAutoOpenDecryptSetup({canDecrypt: canDecryptSelected, configured})) {
          setDecryptDialogMode('create');
          setDecryptPinOpen(true);
          return;
        }
        if (configured && salt) {
          await ensureChatEncryptSession(salt);
        }
      } catch {
        if (!cancelled) {
          setCryptoSalt(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedRoomId, canDecryptSelected]);

  useEffect(() => {
    if (!chatCallEvent || !selectedRoomId || chatCallEvent.roomId !== selectedRoomId) {
      return;
    }
    if (
      chatCallEvent.eventType === 'CALL_STARTED' ||
      chatCallEvent.eventType === 'CALL_JOINED' ||
      chatCallEvent.eventType === 'CALL_LEFT'
    ) {
      void chatApi.getActiveCall(selectedRoomId).then(({data}) => {
        setActiveCall(data.data ?? null);
        if (
          data.data &&
          callSessionJoined &&
          callSessionCallId &&
          data.data.id === callSessionCallId
        ) {
          patchCallSession(data.data);
        }
      });
    }
    if (chatCallEvent.eventType === 'CALL_ENDED') {
      setActiveCall(null);
      if (chatCallEvent.callId === callSessionCallId) {
        leaveCallSession();
      }
    }
  }, [
    chatCallEpoch,
    chatCallEvent,
    selectedRoomId,
    callSessionJoined,
    callSessionCallId,
    patchCallSession,
    leaveCallSession,
  ]);

  async function handleStartOrJoinCall(
    mode: 'voice' | 'video' = 'video',
    voiceChannelId?: string,
    roomIdOverride?: string,
  ) {
    const roomId = roomIdOverride ?? selectedRoomId;
    if (!roomId) {
      return;
    }
    const room = rooms.find(entry => entry.id === roomId) ?? selectedRoom;
    const channelId =
      voiceChannelId ??
      (activeCall?.roomId === roomId ? activeCall.channelId : null) ??
      defaultVoiceChannel(room)?.id ??
      undefined;
    setBusy(true);
    setError(null);
    try {
      const canJoinExisting =
        activeCall &&
        activeCall.roomId === roomId &&
        (!channelId || !activeCall.channelId || activeCall.channelId === channelId);
      const {data} = canJoinExisting
        ? await chatApi.joinCall(roomId, activeCall.id)
        : await chatApi.startCall(roomId, channelId);
      if (data.data) {
        if (!myUserId) {
          setError('Could not start call — missing user id. Try signing in again.');
          return;
        }
        const canEnd =
          data.data.startedByUserId === myUserId ||
          myRole === 'OWNER' ||
          myRole === 'ADMIN';
        setActiveCall(data.data);
        joinCallSession({
          call: data.data,
          roomId,
          roomName: room?.name ?? 'Voice',
          channelName:
            room && isDirectStyleRoom(room)
              ? room.name
              : room?.channels?.find(c => c.id === data.data?.channelId)?.name ?? null,
          myUserId,
          members: roomId === selectedRoomId ? roomMembers : [],
          audioOnly: mode === 'voice',
          canEnd,
        });
      }
    } catch (err) {
      setError(apiErrorMessage(err, mode === 'voice' ? 'Could not start voice call' : 'Could not start video call'));
    } finally {
      setBusy(false);
    }
  }

  async function handleConnectParent(identifier: string) {
    setBusy(true);
    setConnectParentError(null);
    setError(null);
    try {
      await friendsApi.sendRequest(identifier);
      setConnectParentOpen(false);
      await alert({
        title: 'Friend request sent',
        message: `Your friend request was sent to ${identifier}. They’ll see it at the top of Notes.`,
        confirmLabel: 'OK',
      });
      await loadFriendRequests();
    } catch {
      setConnectParentError('Could not send request — check @handle or email');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const timer = window.setInterval(() => pruneExpiredChatTyping(), 1000);
    return () => window.clearInterval(timer);
  }, [pruneExpiredChatTyping]);

  useEffect(() => {
    return () => {
      clearTypingIdleTimer();
      if (typingActiveRef.current && selectedRoomId) {
        typingActiveRef.current = false;
        void chatApi.notifyTyping(selectedRoomId, false).catch(() => undefined);
      }
      if (selectedRoomId) {
        clearChatTypingForRoom(selectedRoomId);
      }
    };
  }, [selectedRoomId, clearChatTypingForRoom]);

  const typingPeers = useMemo(() => {
    if (!selectedRoomId) {
      return [];
    }
    const now = Date.now();
    return (chatTypingByRoom[selectedRoomId] ?? []).filter(peer => peer.expiresAt > now);
  }, [chatTypingByRoom, selectedRoomId]);

  const typingLine = useMemo(() => formatChatTypingLine(typingPeers), [typingPeers]);

  function clearTypingIdleTimer() {
    if (typingIdleTimerRef.current != null) {
      window.clearTimeout(typingIdleTimerRef.current);
      typingIdleTimerRef.current = null;
    }
  }

  function publishTyping(typing: boolean) {
    if (!selectedRoomId) {
      return;
    }
    if (typingActiveRef.current === typing) {
      return;
    }
    typingActiveRef.current = typing;
    void chatApi.notifyTyping(selectedRoomId, typing).catch(() => undefined);
  }

  function stopTypingSignal() {
    clearTypingIdleTimer();
    lastTypingPulseAtRef.current = 0;
    publishTyping(false);
  }

  function pulseTypingFromDraft(nextDraft: string) {
    if (!selectedRoomId || editingMessageId) {
      return;
    }
    if (!nextDraft.trim()) {
      stopTypingSignal();
      return;
    }
    const now = Date.now();
    if (!typingActiveRef.current || now - lastTypingPulseAtRef.current > 2000) {
      typingActiveRef.current = false;
      lastTypingPulseAtRef.current = now;
      publishTyping(true);
    }
    clearTypingIdleTimer();
    typingIdleTimerRef.current = window.setTimeout(() => {
      publishTyping(false);
    }, 2500);
  }

  function handleDraftChange(value: string) {
    setDraft(value);
    pulseTypingFromDraft(value);
  }

  const ownSenderUserId = useMemo(
    () =>
      selectedRoomId
        ? resolveOwnSenderUserId(apiMessages.filter(message => message.roomId === selectedRoomId))
        : null,
    [apiMessages, selectedRoomId],
  );

  const messages = useMemo(() => {
    if (!selectedRoomId) {
      return [];
    }
    const loadedAt = messagesLoadedAt[selectedRoomId] ?? 0;
    const globalClearedAt = chatClearedAt[selectedRoomId];
    const personalClearedAt = personalChatClearedAt[selectedRoomId];
    const ownerDeletedView = showDeletedMessages && Boolean(selectedRoom?.owner);
    const byId = new Map<string, ChatMessageItem>();

    for (const message of apiMessages) {
      if (message.roomId !== selectedRoomId) {
        continue;
      }
      if (
        selectedChannelId &&
        message.channelId &&
        message.channelId !== selectedChannelId
      ) {
        continue;
      }
      const visible = messageForOwnerDeletedView(message, {
        removedForEveryone: Boolean(deletedChatMessageIds[message.id]),
        showDeleted: showDeletedMessages,
        viewerIsRoomOwner: Boolean(selectedRoom?.owner),
        nowMs: presenceNowMs,
      });
      if (!visible) {
        continue;
      }
      const createdMs = new Date(visible.createdAt).getTime();
      if (
        isHiddenByChatClearWatermark({
          createdMs,
          globalClearedAtMs: globalClearedAt,
          personalClearedAtMs: personalClearedAt,
          ownerDeletedView,
        })
      ) {
        continue;
      }
      byId.set(visible.id, visible);
    }

    if (loadedAt > 0) {
      for (const message of liveChatMessages) {
        if (message.roomId !== selectedRoomId) {
          continue;
        }
        if (
          selectedChannelId &&
          message.channelId &&
          message.channelId !== selectedChannelId
        ) {
          continue;
        }
        const visible = messageForOwnerDeletedView(message, {
          removedForEveryone: Boolean(deletedChatMessageIds[message.id]),
          showDeleted: showDeletedMessages,
          viewerIsRoomOwner: Boolean(selectedRoom?.owner),
          nowMs: presenceNowMs,
        });
        if (!visible) {
          continue;
        }
        const createdMs = new Date(visible.createdAt).getTime();
        if (
          isHiddenByChatClearWatermark({
            createdMs,
            globalClearedAtMs: globalClearedAt,
            personalClearedAtMs: personalClearedAt,
            ownerDeletedView,
          })
        ) {
          continue;
        }
        if (createdMs <= loadedAt && !byId.has(visible.id)) {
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

    return withMonotonicReceiptStatuses(
      Array.from(byId.values())
        .map(message => withResolvedOwnership(message, ownSenderUserId))
        .map(message => {
          const patch = receiptPatches[message.id];
          const reactions = reactionPatches[message.id] ?? message.reactions;
          const rawStatus = patch ?? message.receiptStatus;
          const withReceipt = {
            ...message,
            receiptStatus: receiptStatusForViewer(rawStatus, profile?.readReceiptsEnabled),
          };
          return reactions !== message.reactions ? {...withReceipt, reactions} : withReceipt;
        })
        .sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        ),
    );
  }, [
    apiMessages,
    liveChatMessages,
    selectedRoomId,
    selectedChannelId,
    deletedChatMessageIds,
    showDeletedMessages,
    selectedRoom?.owner,
    chatClearedAt,
    personalChatClearedAt,
    messagesLoadedAt,
    receiptPatches,
    reactionPatches,
    ownSenderUserId,
    profile?.readReceiptsEnabled,
    presenceNowMs,
  ]);

  const visibleMessages = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const scoped = query
      ? messages.filter(message => {
          if (!chatDecrypted) {
            return false;
          }
          const revealed = (revealedBodies[message.id] ?? '').toLowerCase();
          return revealed.includes(query);
        })
      : messages;
    // Derive unread from the read cursor (not a mutable counter).
    return scoped.map(message => ({
      ...message,
      unread:
        !message.ownMessage &&
        isAfterReadCursor(message, lastReadMessageId, scoped),
    }));
  }, [messages, searchQuery, lastReadMessageId, chatDecrypted, revealedBodies]);

  function displayMessage(message: ChatMessageItem): ChatMessageItem {
    const body = revealMessageBody(message);
    return {
      ...message,
      body,
      replyTo: message.replyTo
        ? {
            ...message.replyTo,
            bodyPreview: message.replyTo.bodyPreview
              ? isEncryptedChatBody(message.replyTo.bodyPreview)
                ? lockedChatBodyDisplay(message.replyTo.bodyPreview)
                : chatDecrypted
                  ? decodeChatMessagePlaintext(message.replyTo.bodyPreview)
                  : lockedChatBodyDisplay(message.replyTo.bodyPreview)
              : message.replyTo.bodyPreview,
          }
        : message.replyTo,
    };
  }

  function apiErrorMessage(err: unknown, fallback: string): string {
    if (
      axios.isAxiosError(err) &&
      typeof err.response?.data === 'object' &&
      err.response.data !== null &&
      'message' in err.response.data &&
      typeof (err.response.data as {message?: string}).message === 'string'
    ) {
      return (err.response.data as {message: string}).message;
    }
    return fallback;
  }

  async function openDecryptDialog() {
    if (!selectedRoomId || !(selectedRoom?.canDecrypt || selectedRoom?.owner)) {
      return;
    }
    setDecryptPinError(null);
    setBusy(true);
    try {
      const {data} = await chatApi.decryptStatus();
      setDecryptDialogMode(data.data?.configured ? 'unlock' : 'create');
      setDecryptPinOpen(true);
    } catch (err) {
      setDecryptPinError(apiErrorMessage(err, 'Could not check decrypt PIN status'));
      setDecryptDialogMode('unlock');
      setDecryptPinOpen(true);
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlockDecrypt(pin: string) {
    if (!selectedRoomId || !(selectedRoom?.canDecrypt || selectedRoom?.owner)) {
      return;
    }
    setBusy(true);
    setDecryptPinError(null);
    try {
      let salt: string | undefined;
      if (decryptDialogMode === 'create') {
        const created = await chatApi.createDecryptPin(pin);
        salt = created.data.data?.cryptoSalt;
      }
      const unlocked = await chatApi.unlockDecrypt(selectedRoomId, pin);
      salt = salt ?? unlocked.data.data?.cryptoSalt;
      if (!salt) {
        throw new Error('Decrypt salt missing from server');
      }
      await openChatDecryptSession(pin, salt);
      setCryptoSalt(salt);
      setChatDecrypted(true);
      setDecryptPinOpen(false);
    } catch (err) {
      setDecryptPinError(apiErrorMessage(err, 'Could not unlock decrypt'));
    } finally {
      setBusy(false);
    }
  }

  async function handleResetDecryptPin(newPin: string) {
    if (!selectedRoomId || !selectedRoom?.owner) {
      return;
    }
    setBusy(true);
    setDecryptPinError(null);
    try {
      const {data} = await chatApi.resetDecryptPin(selectedRoomId, newPin);
      const salt = data.data?.cryptoSalt;
      if (!salt) {
        throw new Error('Decrypt salt missing from server');
      }
      clearLiveChatMessagesForRoom(selectedRoomId);
      setApiMessages(prev => prev.filter(message => message.roomId !== selectedRoomId));
      setMessagesLoadedAt(prev => ({...prev, [selectedRoomId]: Date.now()}));
      await openChatDecryptSession(newPin, salt);
      setCryptoSalt(salt);
      setChatDecrypted(true);
      setDecryptPinOpen(false);
      setNotice('Decrypt code reset. This room\'s notes history was deleted.');
    } catch (err) {
      setDecryptPinError(apiErrorMessage(err, 'Could not reset decrypt code'));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!chatDecrypted) {
      setRevealedBodies({});
      return;
    }
    const key = getChatDecryptKey();
    let cancelled = false;
    void (async () => {
      const next: Record<string, string> = {};
      for (const message of apiMessages) {
        if (!message.body) {
          continue;
        }
        if (isEncryptedChatBody(message.body)) {
          if (!key) {
            next[message.id] = lockedChatBodyDisplay(message.body);
            continue;
          }
          try {
            next[message.id] = await decryptChatBody(message.body, key);
          } catch {
            next[message.id] = lockedChatBodyDisplay(message.body);
          }
        } else {
          next[message.id] = decodeChatMessagePlaintext(message.body);
        }
      }
      if (!cancelled) {
        setRevealedBodies(next);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [chatDecrypted, apiMessages]);

  function revealMessageBody(message: {id: string; body?: string | null}): string {
    if (!message.body) {
      return '';
    }
    // Pending outbox bubbles already carry plaintext displayBody.
    if (message.id.startsWith('pending:')) {
      return message.body;
    }
    if (!chatDecrypted) {
      return lockedChatBodyDisplay(message.body);
    }
    if (revealedBodies[message.id]) {
      return revealedBodies[message.id];
    }
    // Prefer padded/scrambled body over a lock placeholder while decrypt catches up.
    if (isEncryptedChatBody(message.body)) {
      return lockedChatBodyDisplay(message.body);
    }
    return decodeChatMessagePlaintext(message.body);
  }

  async function sealOutgoingBody(plaintext: string): Promise<string> {
    return encodeOutgoingChatBody(plaintext, cryptoSalt);
  }

  function rejectIfDecryptCodeInDraft(plaintext: string): boolean {
    if (!plaintext || !outgoingBodyLeaksDecryptCode(plaintext)) {
      return false;
    }
    setNotice('Do not send the decrypt code in notes. Keep it offline only.');
    return true;
  }

  function requireDecryptToSend(): boolean {
    // Always allow send — bodies are sealed as random-looking text (AES if key known).
    // View plaintext still requires ⋮ → Decrypt notes.
    return true;
  }

  const unreadMessages = useMemo(
    () => unreadAfterCursor(visibleMessages, lastReadMessageId),
    [visibleMessages, lastReadMessageId],
  );
  const liveUnreadCount = unreadMessages.length;
  const unreadCount = Math.max(liveUnreadCount, unreadDivider?.count ?? 0);
  const firstUnreadId = unreadDivider?.firstId ?? unreadMessages[0]?.id ?? null;

  const messageGroups = useMemo(
    () => groupMessagesByDate(visibleMessages),
    [visibleMessages],
  );

  // Unconfirmed outgoing messages for the open room/channel, shown after the confirmed ones.
  const pendingMessages = useMemo<ChatMessageItem[]>(() => {
    if (!selectedRoomId || outbox.items.length === 0) {
      return [];
    }
    const confirmed = new Set<string>();
    for (const message of messages) {
      if (message.clientMessageId) {
        confirmed.add(message.clientMessageId);
      }
    }
    return outbox.items
      .filter(
        item =>
          item.roomId === selectedRoomId &&
          !confirmed.has(item.clientId) &&
          (!selectedChannelId || !item.channelId || item.channelId === selectedChannelId),
      )
      .map(item => ({
        id: `pending:${item.clientId}`,
        clientMessageId: item.clientId,
        sendState: item.status,
        roomId: item.roomId,
        channelId: item.channelId ?? null,
        senderUserId: ownSenderUserId ?? myUserId ?? '',
        senderLabel: ownDisplayName,
        messageType: 'TEXT' as const,
        body: item.displayBody ?? item.body,
        ownMessage: true,
        createdAt: item.createdAt,
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outbox.items, messages, selectedRoomId, selectedChannelId, ownSenderUserId, myUserId]);

  const footerLearningChallenge = useMemo(() => {
    if (!selectedRoomId || visibleMessages.length === 0) {
      return null;
    }
    const latest = visibleMessages[visibleMessages.length - 1];
    const avoidId = pickLearningQuestion(latest.id).id;
    return pickLearningQuestion(
      learningChallengeSeed(selectedRoomId, latest.id),
      avoidId,
      {preferExamPractice: true},
    );
  }, [selectedRoomId, visibleMessages, learningPoolVersion]);

  const notebookColorsByUserId = useMemo(
    () => assignNotebookParentColors(roomMembers),
    [roomMembers],
  );

  const editingMessage = useMemo(
    () => messages.find(message => message.id === editingMessageId) ?? null,
    [messages, editingMessageId],
  );

  const selectTextChannel = useCallback(
    (roomId: string, channelId: string | null) => {
      setSelectedRoomId(roomId);
      setSelectedChannelId(channelId);
      setChatDecrypted(false);
      setRevealedBodies({});
      setDecryptPinOpen(false);
      setDecryptPinError(null);
      setReplyingTo(null);
      // Discord-like: keep the call, float it, show the text channel.
      if (inCall) {
        setCallSessionMinimized(true);
      }
      if (workspace.isMobile) {
        workspace.closeRoomsDrawer();
      }
    },
    [inCall, workspace.isMobile, workspace.closeRoomsDrawer],
  );

  const selectRoom = useCallback(
    (roomId: string) => {
      const room = rooms.find(entry => entry.id === roomId);
      selectTextChannel(roomId, defaultTextChannel(room)?.id ?? null);
    },
    [rooms, selectTextChannel],
  );

  const selectVoiceChannel = useCallback(
    (roomId: string, channelId: string) => {
      setSelectedRoomId(roomId);
      const room = rooms.find(entry => entry.id === roomId);
      if (!selectedChannelId || selectedRoomId !== roomId) {
        setSelectedChannelId(defaultTextChannel(room)?.id ?? null);
      }
      // Already in this voice channel → return to full stage (leave floating PiP).
      if (
        callSessionJoined &&
        callSessionRoomId === roomId &&
        (!callSessionChannelId || callSessionChannelId === channelId)
      ) {
        setCallSessionMinimized(false);
        return;
      }
      setCallSessionMinimized(false);
      void handleStartOrJoinCall('voice', channelId, roomId);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      rooms,
      selectedChannelId,
      selectedRoomId,
      callSessionJoined,
      callSessionRoomId,
      callSessionChannelId,
    ],
  );

  const handleMobileBackFromChat = useCallback(() => {
    setSelectedRoomId(null);
    setSelectedChannelId(null);
    setChatDecrypted(false);
    setDecryptPinOpen(false);
    setDecryptPinError(null);
    setShowInvite(false);
    setSearchOpen(false);
    setReplyingTo(null);
    if (workspace.isMobile) {
      roomsDrawerDismissedRef.current = false;
      workspace.openRoomsDrawer();
    }
  }, [workspace.isMobile, workspace.openRoomsDrawer]);

  const handleCloseRoomsDrawer = useCallback(() => {
    roomsDrawerDismissedRef.current = true;
    workspace.closeRoomsDrawer();
  }, [workspace.closeRoomsDrawer]);

  function handleRemoveRoom(roomId: string) {
    const room = rooms.find(entry => entry.id === roomId);
    if (!room) {
      return;
    }
    if (room.owner) {
      void handleDeleteRoom(roomId);
      return;
    }
    void handleLeaveRoom(roomId);
  }

  useEffect(() => {
    if (!workspace.isMobile || !location.pathname.endsWith('/chat')) {
      return;
    }
    if (selectedRoomId) {
      workspace.closeRoomsDrawer();
    }
  }, [workspace.isMobile, selectedRoomId, workspace.closeRoomsDrawer]);

  useEffect(() => {
    if (!workspace.isMobile || !location.pathname.endsWith('/chat')) {
      return;
    }
    if (roomsDrawerDismissedRef.current || selectedRoomId) {
      return;
    }
    workspace.openRoomsDrawer();
  }, [location.pathname, workspace.isMobile, selectedRoomId, workspace.openRoomsDrawer]);

  useEffect(() => {
    if (!location.pathname.endsWith('/chat')) {
      return;
    }
    roomsDrawerDismissedRef.current = false;
  }, [location.pathname]);

  const loadRooms = useCallback(async () => {
    try {
      const {data} = await chatApi.listRooms();
      const apiRooms = data.data ?? [];
      const removed = useRealtimeStore.getState().removedChatRoomIds;
      const next = apiRooms.filter(room => !removed[room.id]);
      for (const id of Object.keys(removed)) {
        if (!apiRooms.some(room => room.id === id)) {
          unmarkChatRoomRemoved(id);
        }
      }
      pruneLiveChatMessages(next.map(room => room.id));
      for (const room of next) {
        if (room.chatClearedAt) {
          syncPersonalChatClearedAt(room.id, new Date(room.chatClearedAt).getTime());
        }
      }
      setRooms(next);
      setSelectedRoomId(prev => {
        const pickPreferred = () => {
          if (roomFromQuery && next.some(room => room.id === roomFromQuery)) {
            return roomFromQuery;
          }
          if (!chatDmsEnabled) {
            return next.find(room => !isDirectStyleRoom(room))?.id ?? null;
          }
          return next[0]?.id ?? null;
        };
        if (roomFromQuery && next.some(room => room.id === roomFromQuery)) {
          return roomFromQuery;
        }
        if (prev && next.some(room => room.id === prev)) {
          const current = next.find(room => room.id === prev);
          if (!chatDmsEnabled && current && isDirectStyleRoom(current)) {
            return pickPreferred();
          }
          return prev;
        }
        if (prev && !next.some(room => room.id === prev)) {
          return pickPreferred();
        }
        if (!prev && initialRoomLoadRef.current && next.length > 0) {
          initialRoomLoadRef.current = false;
          if (!window.matchMedia('(max-width: 900px)').matches) {
            return pickPreferred();
          }
          return prev;
        }
        return prev;
      });
      if (initialRoomLoadRef.current && next.length === 0) {
        initialRoomLoadRef.current = false;
      }
      setApiMessages(prev => {
        if (prev.length === 0) {
          return prev;
        }
        const allowed = new Set(next.map(room => room.id));
        return prev.filter(message => allowed.has(message.roomId));
      });
    } catch {
      setError('Failed to load notebooks');
    }
  }, [chatDmsEnabled, pruneLiveChatMessages, roomFromQuery, unmarkChatRoomRemoved, syncPersonalChatClearedAt]);

  useEffect(() => {
    if (chatDmsEnabled || !selectedRoomId) {
      return;
    }
    const current = rooms.find(room => room.id === selectedRoomId);
    if (!current || !isDirectStyleRoom(current)) {
      return;
    }
    const server = rooms.find(room => !isDirectStyleRoom(room));
    if (server) {
      selectRoom(server.id);
    } else {
      setSelectedRoomId(null);
      setSelectedChannelId(null);
    }
  }, [chatDmsEnabled, rooms, selectedRoomId, selectRoom]);

  const mentionTokens = useMemo(() => collectMentionTokens(roomMembers), [roomMembers]);

  const mentionableMembers = useMemo(() => {
    if (!myUserId) {
      return roomMembers;
    }
    return roomMembers.filter(member => member.userId !== myUserId);
  }, [roomMembers, myUserId]);

  const loadRoomMembers = useCallback(async (roomId: string) => {
    try {
      const {data} = await chatApi.listMembers(roomId);
      setRoomMembers(data.data ?? []);
    } catch {
      setRoomMembers([]);
    }
  }, []);

  const loadPartnerPresence = useCallback(async (roomId: string) => {
    try {
      const {data} = await chatApi.partnerPresence(roomId);
      const payload = data.data;
      if (!payload?.userId) {
        return;
      }
      useRealtimeStore.getState().upsertPartnerPresence(roomId, {
        userId: payload.userId,
        online: Boolean(payload.online),
        lastSeenAt: payload.lastSeenAt ?? null,
        hidden: Boolean(payload.hidden),
      });
    } catch {
      // Presence is best-effort; header falls back to member count.
    }
  }, []);

  const loadMembersPresence = useCallback(async (roomId: string) => {
    try {
      const {data} = await chatApi.membersPresence(roomId);
      const entries = (data.data ?? []).map(entry => ({
        userId: entry.userId,
        online: Boolean(entry.online),
        lastSeenAt: entry.lastSeenAt ?? null,
        hidden: Boolean(entry.hidden),
      }));
      useRealtimeStore.getState().setMemberPresenceForRoom(roomId, entries);
    } catch {
      // Roster presence is best-effort.
    }
  }, []);

  async function handleRemoveMember(userId: string) {
    if (!selectedRoomId) {
      return;
    }
    await chatApi.removeMember(selectedRoomId, userId);
    await loadRoomMembers(selectedRoomId);
    await loadRooms();
  }

  async function handleUpdateMember(
    userId: string,
    patch: {role?: 'ADMIN' | 'MEMBER'; muted?: boolean; canDecrypt?: boolean},
  ) {
    if (!selectedRoomId) {
      return;
    }
    await chatApi.updateMember(selectedRoomId, userId, patch);
    await loadRoomMembers(selectedRoomId);
    await loadRooms();
  }

  async function handleTransferOwnership(userId: string) {
    if (!selectedRoomId) {
      return;
    }
    await chatApi.transferOwnership(selectedRoomId, userId);
    await loadRoomMembers(selectedRoomId);
    await loadRooms();
  }

  async function handleMembersPanelShareChange(shared: boolean) {
    if (!selectedRoomId) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const {data} = await chatApi.setMembersPanelShared(selectedRoomId, shared);
      const updated = data.data;
      if (updated) {
        setRooms(prev => prev.map(room => (room.id === updated.id ? {...room, ...updated} : room)));
      } else {
        await loadRooms();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update Members panel sharing');
    } finally {
      setBusy(false);
    }
  }

  const loadInvites = useCallback(async () => {
    try {
      const {data} = await chatApi.listPendingInvites();
      setInvites(data.data ?? []);
    } catch {
      setError('Failed to load invites');
    }
  }, []);

  const loadFriendRequests = useCallback(async () => {
    try {
      const {data} = await friendsApi.pendingIncoming();
      setFriendRequests(data.data ?? []);
    } catch {
      // Non-fatal — banner stays empty.
    }
  }, []);

  const loadFriends = useCallback(async () => {
    try {
      const {data} = await friendsApi.list();
      setFriends(data.data ?? []);
    } catch {
      // Non-fatal.
    }
  }, []);

  const loadMessages = useCallback(
    async (roomId: string, channelId?: string | null) => {
      const loadGen = ++messagesLoadGenRef.current;
      try {
        const {data} = await chatApi.listMessages(
          roomId,
          0,
          50,
          channelId ?? undefined,
          includeDeletedRef.current,
        );
        if (loadGen !== messagesLoadGenRef.current) {
          return;
        }
        const roomMessages = data.data ?? [];
        syncLiveChatMessagesFromApi(roomId, roomMessages);
        setApiMessages(prev => [
          ...prev.filter(
            message =>
              message.roomId !== roomId ||
              (channelId != null &&
                message.channelId != null &&
                message.channelId !== channelId),
          ),
          ...roomMessages,
        ]);
        setMessagesLoadedAt(prev => ({...prev, [roomId]: Date.now()}));
      } catch {
        if (loadGen !== messagesLoadGenRef.current) {
          return;
        }
        setError('Failed to load messages');
      }
    },
    [syncLiveChatMessagesFromApi],
  );

  useEffect(() => {
    initialRoomLoadRef.current = true;
    void loadRooms();
    void loadInvites();
  }, [loadRooms, loadInvites, chatRoomsEpoch, location.pathname]);

  useEffect(() => {
    void loadInvites();
  }, [loadInvites, chatInvitesEpoch]);

  useEffect(() => {
    if (!chatFriendsEnabled) {
      setFriends([]);
      setFriendRequests([]);
      return;
    }
    void loadFriendRequests();
    void loadFriends();
  }, [chatFriendsEnabled, loadFriendRequests, loadFriends, friendsEpoch, chatRoomsEpoch]);

  async function respondFriendRequest(requestId: string, accept: boolean) {
    setBusy(true);
    setError(null);
    try {
      const {data} = await friendsApi.respond(requestId, accept);
      setFriendRequests(prev => prev.filter(req => req.id !== requestId));
      await loadFriends();
      await loadRooms();
      const roomId = data.data?.dmRoomId;
      if (accept && roomId) {
        const {data: roomsData} = await chatApi.listRooms();
        const room = (roomsData.data ?? []).find(entry => entry.id === roomId);
        if (room) {
          setRooms(prev => [room, ...prev.filter(existing => existing.id !== room.id)]);
          selectTextChannel(room.id, defaultTextChannel(room)?.id ?? null);
        }
        await alert({
          title: 'Friend request accepted',
          message: 'You’re friends now. A direct message is ready in the sidebar.',
          confirmLabel: 'OK',
        });
      } else if (!accept) {
        await alert({
          title: 'Friend request declined',
          message: 'The request was declined.',
          confirmLabel: 'OK',
        });
      }
    } catch {
      setError('Could not respond to friend request');
    } finally {
      setBusy(false);
    }
  }

  async function handleSelectFriend(friend: {
    friendshipId?: string;
    userId: string;
    label: string;
    nickname: string;
    dmRoomId?: string | null;
  }) {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const {data} = await friendsApi.openDm(friend.userId);
      const roomId = data.data?.dmRoomId;
      if (!roomId) {
        await alert({
          title: 'Could not open notes',
          message: 'No direct message is available for this friend yet.',
          confirmLabel: 'OK',
        });
        return;
      }
      setFriends(prev =>
        prev.map(entry =>
          entry.userId === friend.userId ? {...entry, dmRoomId: roomId} : entry,
        ),
      );
      const {data: roomsData} = await chatApi.listRooms();
      const list = roomsData.data ?? [];
      setRooms(list);
      const room = list.find(entry => entry.id === roomId);
      if (!room) {
        await alert({
          title: 'Could not open notes',
          message: 'The direct message room could not be loaded. Try refreshing.',
          confirmLabel: 'OK',
        });
        return;
      }
      selectTextChannel(room.id, defaultTextChannel(room)?.id ?? null);
    } catch {
      setError('Could not open direct message');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveFriend(friend: {
    userId: string;
    label: string;
    nickname: string;
  }) {
    const display = friend.nickname || friend.label;
    const ok = await confirm({
      title: 'Remove friend?',
      message: `${display} will be removed from your friends list. Your direct message history is kept.`,
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await friendsApi.remove(friend.userId);
      setFriends(prev => prev.filter(entry => entry.userId !== friend.userId));
      await alert({
        title: 'Friend removed',
        message: `${display} is no longer on your friends list.`,
        confirmLabel: 'OK',
      });
    } catch {
      setError('Could not remove friend');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!selectedRoomId) {
      return;
    }
    setEditingMessageId(null);
    setEditDraft('');
    setShowInvite(false);
    setSearchOpen(false);
    setSearchQuery('');
    setMessagesLoadedAt(prev => {
      const next = {...prev};
      delete next[selectedRoomId];
      return next;
    });
    setApiMessages(prev => prev.filter(message => message.roomId !== selectedRoomId));
    void loadMessages(selectedRoomId, selectedChannelId);
    void loadRoomMembers(selectedRoomId);
    // Do not depend on `rooms` — room-list bumps after send would clear/reload the thread.
  }, [selectedRoomId, selectedChannelId, loadMessages, loadRoomMembers]);

  useEffect(() => {
    if (!selectedRoomId) {
      return;
    }
    void loadRoomMembers(selectedRoomId);
    void loadMembersPresence(selectedRoomId);
    const room = rooms.find(entry => entry.id === selectedRoomId);
    if (room && isDirectStyleRoom(room)) {
      void loadPartnerPresence(selectedRoomId);
    }
  }, [
    selectedRoomId,
    loadRoomMembers,
    loadMembersPresence,
    loadPartnerPresence,
    chatRoomsEpoch,
    rooms,
  ]);

  useEffect(() => {
    const timer = window.setInterval(() => setPresenceNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!selectedRoomId || !chatClearedEpoch[selectedRoomId]) {
      return;
    }
    setApiMessages(prev => prev.filter(message => message.roomId !== selectedRoomId));
    setMessagesLoadedAt(prev => ({...prev, [selectedRoomId]: Date.now()}));
    void loadMessages(selectedRoomId);
  }, [chatClearedEpoch, selectedRoomId, loadMessages]);

  const patchMessage = useCallback((messageId: string, patch: Partial<ChatMessageItem>) => {
    setApiMessages(prev =>
      prev.map(message => (message.id === messageId ? {...message, ...patch} : message)),
    );
  }, []);

  useEffect(() => {
    const keep = showDeletedMessages && Boolean(selectedRoom?.owner);
    setApiMessages(prev => {
      if (keep) {
        let changed = false;
        const next = prev.map(message => {
          if (!deletedChatMessageIds[message.id] || message.deleted) {
            return message;
          }
          changed = true;
          return {...message, deleted: true};
        });
        return changed ? next : prev;
      }
      let changed = false;
      const next = prev.flatMap(message => {
        if (!deletedChatMessageIds[message.id]) {
          return [message];
        }
        if (message.ownMessage || (message.deleted && message.deletedVisibleUntil)) {
          if (message.deleted && !message.body && message.deletedVisibleUntil) {
            return [message];
          }
          changed = true;
          return [deletedNoticeTombstone(message, message.deletedVisibleUntil ?? deletedNoticeVisibleUntil())];
        }
        if (!message.ownMessage && message.unread) {
          if (message.deleted && !message.body) {
            return [message];
          }
          changed = true;
          return [deletedNoticeTombstone(message)];
        }
        changed = true;
        return [];
      });
      return changed ? next : prev;
    });
  }, [deletedChatMessageIds, showDeletedMessages, selectedRoom?.owner]);

  const showDeletedReloadRef = useRef(showDeletedMessages);
  useEffect(() => {
    if (showDeletedReloadRef.current === showDeletedMessages) {
      return;
    }
    showDeletedReloadRef.current = showDeletedMessages;
    if (!selectedRoomId || !selectedRoom?.owner) {
      return;
    }
    void loadMessages(selectedRoomId, selectedChannelId);
  }, [
    showDeletedMessages,
    selectedRoomId,
    selectedRoom?.owner,
    selectedChannelId,
    loadMessages,
  ]);

  useEffect(() => {
    deliveredMarkedRef.current.clear();
    lastReadMarkedRef.current = null;
    initialScrollDoneRef.current = null;
    suppressMarkReadRef.current = false;
    setUnreadDivider(null);
    setAtBottom(false);
    const roomCursor =
      rooms.find(room => room.id === selectedRoomId)?.lastReadMessageId ?? null;
    setReadCursor(roomCursor ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when switching rooms
  }, [selectedRoomId]);

  useEffect(() => {
    const root = messagesScrollRef.current;
    const end = messagesEndRef.current;
    if (!root || !end || !selectedRoomId) {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setAtBottom(entry?.isIntersecting ?? false),
      {root, threshold: 0.25},
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [selectedRoomId, visibleMessages.length]);

  useEffect(() => {
    if (!selectedRoomId || visibleMessages.length === 0 || searchQuery.trim()) {
      return;
    }
    if (initialScrollDoneRef.current === selectedRoomId) {
      return;
    }
    if (!messagesLoadedAt[selectedRoomId]) {
      return;
    }

    // Seed cursor from raw API unread flags (before cursor overlay).
    const roomApiMessages = apiMessages.filter(message => message.roomId === selectedRoomId);
    const serverFirstUnread = roomApiMessages.find(
      message => !message.ownMessage && message.unread,
    );
    if (serverFirstUnread) {
      const prev = previousMessageId(roomApiMessages, serverFirstUnread.id);
      setReadCursor(prev);
    } else if (!lastReadMessageIdRef.current) {
      const room = rooms.find(entry => entry.id === selectedRoomId);
      if ((room?.unreadCount ?? 0) > 0 && room?.lastReadMessageId) {
        setReadCursor(room.lastReadMessageId);
      }
    }

    initialScrollDoneRef.current = selectedRoomId;
    const cursor = lastReadMessageIdRef.current;
    const openedUnread = unreadAfterCursor(
      roomApiMessages.map(message => ({
        ...message,
        unread:
          !message.ownMessage &&
          (cursor
            ? isAfterReadCursor(message, cursor, roomApiMessages)
            : Boolean(message.unread)),
      })),
      cursor,
    );
    const firstUnread = openedUnread[0];
    requestAnimationFrame(() => {
      if (firstUnread) {
        suppressMarkReadRef.current = true;
        setUnreadDivider({firstId: firstUnread.id, count: openedUnread.length});
        document
          .getElementById(`chat-message-${firstUnread.id}`)
          ?.scrollIntoView({block: 'center', behavior: 'auto'});
        setAtBottom(false);
      } else {
        suppressMarkReadRef.current = false;
        setUnreadDivider(null);
        messagesEndRef.current?.scrollIntoView({behavior: 'auto'});
        setAtBottom(true);
      }
    });
  }, [selectedRoomId, visibleMessages, messagesLoadedAt, searchQuery, apiMessages, rooms]);

  useEffect(() => {
    if (!selectedRoomId || visibleMessages.length === 0) {
      return;
    }
    const pending = visibleMessages
      .filter(message => !message.ownMessage && !deliveredMarkedRef.current.has(message.id))
      .map(message => message.id);
    if (pending.length === 0) {
      return;
    }
    pending.forEach(id => deliveredMarkedRef.current.add(id));
    void chatApi.markDelivered(selectedRoomId, pending).catch(() => undefined);
  }, [selectedRoomId, visibleMessages]);

  // Keep frozen divider count in sync when more messages arrive while still unread.
  useEffect(() => {
    if (!unreadDivider || !suppressMarkReadRef.current) {
      return;
    }
    if (liveUnreadCount > unreadDivider.count) {
      setUnreadDivider(prev =>
        prev ? {...prev, count: liveUnreadCount} : prev,
      );
    }
  }, [liveUnreadCount, unreadDivider]);

  // WhatsApp: at the bottom ⇒ advance read cursor — but not until the user scrolls
  // after opening onto unread (otherwise short chats never show the divider).
  useEffect(() => {
    if (!selectedRoomId || !atBottom || visibleMessages.length === 0) {
      return;
    }
    if (initialScrollDoneRef.current !== selectedRoomId) {
      return;
    }
    if (suppressMarkReadRef.current) {
      return;
    }
    const lastIncoming = [...visibleMessages].reverse().find(message => !message.ownMessage);
    if (!lastIncoming || lastIncoming.id === lastReadMarkedRef.current) {
      return;
    }
    const nextCursor = advanceReadCursor(
      lastReadMessageIdRef.current,
      lastIncoming.id,
      visibleMessages,
    );
    if (nextCursor === lastReadMessageIdRef.current && lastIncoming.id === lastReadMarkedRef.current) {
      return;
    }
    lastReadMarkedRef.current = lastIncoming.id;
    const epoch = readMarkEpochRef.current;
    setReadCursor(nextCursor);
    setUnreadDivider(null);
    void chatApi
      .markRead(selectedRoomId, lastIncoming.id)
      .then(() => {
        if (epoch !== readMarkEpochRef.current) {
          return;
        }
        useRealtimeStore.getState().markRoomIncomingRead(selectedRoomId);
        setApiMessages(prev =>
          prev.map(message =>
            message.roomId === selectedRoomId && !message.ownMessage
              ? withDeletedNoticeRead(message)
              : message,
          ),
        );
        setRooms(prev =>
          prev.map(room =>
            room.id === selectedRoomId
              ? {...room, lastReadMessageId: lastIncoming.id, unreadCount: 0}
              : room,
          ),
        );
      })
      .catch(() => undefined);
  }, [selectedRoomId, atBottom, visibleMessages]);

  useEffect(() => {
    if (!atBottom || searchQuery.trim()) {
      return;
    }
    if (initialScrollDoneRef.current !== selectedRoomId) {
      return;
    }
    if (suppressMarkReadRef.current) {
      return;
    }
    messagesEndRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [visibleMessages.length, atBottom, searchQuery, selectedRoomId]);

  useEffect(() => {
    if (pendingMessages.length > 0 && atBottom) {
      messagesEndRef.current?.scrollIntoView({behavior: 'smooth'});
    }
  }, [pendingMessages.length, atBottom]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || unreadAfterCursor(visibleMessages, lastReadMessageIdRef.current).length === 0) {
        return;
      }
      catchUpReadRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visibleMessages]);

  useEffect(() => {
    const urls = pendingFiles.map(file => URL.createObjectURL(file));
    setPendingPreviewUrls(urls);
    return () => {
      urls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [pendingFiles]);

  function clearPendingFiles() {
    setPendingFiles([]);
    if (composerFileInputRef.current) {
      composerFileInputRef.current.value = '';
    }
  }

  function removePendingFile(index: number) {
    setPendingFiles(prev => prev.filter((_, i) => i !== index));
    if (composerFileInputRef.current) {
      composerFileInputRef.current.value = '';
    }
  }

  const pendingFilesRef = useRef(pendingFiles);
  pendingFilesRef.current = pendingFiles;

  const acceptPendingMediaFiles = useCallback((files: File[]) => {
    if (files.length === 0) {
      return;
    }
    const result = acceptChatMediaFiles(files, pendingFilesRef.current);
    setPendingFiles(result.files);
    setError(result.error);
    window.requestAnimationFrame(() => {
      composerTextareaRef.current?.focus();
    });
  }, []);

  function handleFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) {
      return;
    }
    acceptPendingMediaFiles(files);
    event.target.value = '';
  }

  async function handleCreateRoom(event: FormEvent) {
    event.preventDefault();
    const name = newRoomName.trim();
    if (!name) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const {data} = await chatApi.createRoom(name);
      const room = data.data;
      if (room) {
        setRooms(prev => [room, ...prev]);
        selectTextChannel(room.id, defaultTextChannel(room)?.id ?? null);
        setNewRoomName('');
      }
    } catch {
      setError('Could not create server');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateChannel(
    roomId: string,
    name: string,
    channelType: 'TEXT' | 'VOICE',
  ) {
    setBusy(true);
    setError(null);
    try {
      const {data} = await chatApi.createChannel(roomId, name, channelType);
      const channel = data.data;
      if (!channel) {
        return;
      }
      setRooms(prev =>
        prev.map(room =>
          room.id === roomId
            ? {...room, channels: [...(room.channels ?? []), channel]}
            : room,
        ),
      );
      if (channelType === 'TEXT') {
        selectTextChannel(roomId, channel.id);
      } else {
        selectVoiceChannel(roomId, channel.id);
      }
    } catch {
      setError('Could not create channel');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteRoom(roomId: string) {
    const room = rooms.find(entry => entry.id === roomId);
    if (!room?.owner) {
      return;
    }
    if (
      !(await confirm({
        title: 'Delete room',
        message: `Delete "${room.name}"? This removes the room for all members.`,
        confirmLabel: 'Delete room',
        danger: true,
      }))
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    const wasSelected = selectedRoomId === roomId;
    setRooms(prev => prev.filter(entry => entry.id !== roomId));
    if (wasSelected) {
      setSelectedRoomId(null);
      setApiMessages([]);
      if (workspace.isMobile) {
        roomsDrawerDismissedRef.current = false;
        workspace.openRoomsDrawer();
      }
    }
    markChatRoomRemoved(roomId);
    try {
      await chatApi.deleteRoom(roomId);
    } catch (err) {
      unmarkChatRoomRemoved(roomId);
      await loadRooms();
      const apiMessage =
        axios.isAxiosError(err) &&
        typeof err.response?.data === 'object' &&
        err.response.data !== null &&
        'message' in err.response.data &&
        typeof (err.response.data as {message?: string}).message === 'string'
          ? (err.response.data as {message: string}).message
          : null;
      setError(apiMessage ?? 'Could not delete room');
    } finally {
      setBusy(false);
    }
  }

  async function handleClearChat(roomId: string) {
    const room = rooms.find(entry => entry.id === roomId);
    if (!room) {
      return;
    }
    if (
      !(await confirm({
        title: 'Clear notes',
        message: `Clear messages in "${room.name}" on this device only? Other members will still see the notes.`,
        confirmLabel: 'Clear notes',
        danger: true,
      }))
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    messagesLoadGenRef.current += 1;
    try {
      await chatApi.clearChat(roomId);
      clearPersonalChatForRoom(roomId);
      setApiMessages(prev => prev.filter(message => message.roomId !== roomId));
      setMessagesLoadedAt(prev => ({...prev, [roomId]: Date.now()}));
      if (selectedRoomId === roomId) {
        await loadMessages(roomId);
      }
      setNotice('Notes cleared on this device.');
    } catch {
      setError('Could not clear notes');
      if (selectedRoomId === roomId) {
        void loadMessages(roomId);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleClearHistory(roomId: string) {
    const room = rooms.find(entry => entry.id === roomId);
    const role = (room?.myRole ?? (room?.owner ? 'OWNER' : 'MEMBER')) as ChatMemberRole;
    if (!room || !canClearHistoryForEveryone(role)) {
      return;
    }
    if (
      !(await confirm({
        title: 'Clear history for everyone',
        message: `Remove all messages in "${room.name}" for every member? The room stays — owners and admins can do this.`,
        confirmLabel: 'Clear history',
        danger: true,
      }))
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    messagesLoadGenRef.current += 1;
    try {
      await chatApi.clearHistory(roomId);
      clearLiveChatMessagesForRoom(roomId);
      setApiMessages(prev => prev.filter(message => message.roomId !== roomId));
      setMessagesLoadedAt(prev => ({...prev, [roomId]: Date.now()}));
      if (selectedRoomId === roomId) {
        await loadMessages(roomId);
      }
      setNotice('Notes history cleared.');
    } catch (err) {
      const apiMessage =
        axios.isAxiosError(err) &&
        err.response?.data &&
        typeof err.response.data === 'object' &&
        err.response.data !== null &&
        'message' in err.response.data &&
        typeof (err.response.data as {message?: string}).message === 'string'
          ? (err.response.data as {message: string}).message
          : null;
      setError(apiMessage ?? 'Could not clear notes history');
      if (selectedRoomId === roomId) {
        void loadMessages(roomId);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleLeaveRoom(roomId: string) {
    const room = rooms.find(entry => entry.id === roomId);
    if (!room || room.owner) {
      return;
    }
    if (
      !(await confirm({
        title: 'Leave room',
        message: `Leave "${room.name}"? You can be invited again later.`,
        confirmLabel: 'Leave room',
        danger: true,
      }))
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    const wasSelected = selectedRoomId === roomId;
    setRooms(prev => prev.filter(entry => entry.id !== roomId));
    if (wasSelected) {
      setSelectedRoomId(null);
      setApiMessages([]);
      if (workspace.isMobile) {
        roomsDrawerDismissedRef.current = false;
        workspace.openRoomsDrawer();
      }
    }
    markChatRoomRemoved(roomId);
    try {
      await chatApi.leaveRoom(roomId);
    } catch {
      unmarkChatRoomRemoved(roomId);
      await loadRooms();
      setError('Could not leave room');
    } finally {
      setBusy(false);
    }
  }

  async function handleInvite(event: FormEvent) {
    event.preventDefault();
    if (!selectedRoomId) {
      return;
    }
    const identifier = inviteIdentifier.trim();
    if (!identifier) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await chatApi.invite(selectedRoomId, identifier);
      setInviteIdentifier('');
      setShowInvite(false);
    } catch {
      setError('Could not send invite — check handle or email');
    } finally {
      setBusy(false);
    }
  }

  async function respondInvite(inviteId: string, accept: boolean) {
    setBusy(true);
    setError(null);
    try {
      const {data} = await chatApi.respondInvite(inviteId, accept);
      setInvites(prev => prev.filter(invite => invite.id !== inviteId));
      if (accept && data.data?.roomId) {
        selectRoom(data.data.roomId);
        void loadRooms();
      }
    } catch {
      setError('Could not respond to invite');
    } finally {
      setBusy(false);
    }
  }

  function catchUpRead() {
    if (!selectedRoomId) {
      return;
    }
    readMarkEpochRef.current += 1;
    suppressMarkReadRef.current = false;
    setUnreadDivider(null);
    const lastIncoming = [...visibleMessages].reverse().find(message => !message.ownMessage);
    if (!lastIncoming) {
      setReadCursor(null);
      return;
    }
    lastReadMarkedRef.current = lastIncoming.id;
    setReadCursor(lastIncoming.id);
    setAtBottom(true);
    void chatApi
      .markRead(selectedRoomId, lastIncoming.id)
      .then(() => {
        useRealtimeStore.getState().markRoomIncomingRead(selectedRoomId);
        setApiMessages(prev =>
          prev.map(message =>
            message.roomId === selectedRoomId && !message.ownMessage
              ? withDeletedNoticeRead(message)
              : message,
          ),
        );
        setRooms(prev =>
          prev.map(room =>
            room.id === selectedRoomId
              ? {...room, lastReadMessageId: lastIncoming.id, unreadCount: 0}
              : room,
          ),
        );
      })
      .catch(() => undefined);
  }
  catchUpReadRef.current = catchUpRead;

  async function handleSendMessage(event: FormEvent) {
    event.preventDefault();
    if (!selectedRoomId) {
      return;
    }
    const body = draft.trim();
    if (!body && pendingFiles.length === 0) {
      return;
    }
    if (pendingFiles.some(file => file.size === 0)) {
      setError('Selected file is empty — pick the image again');
      return;
    }
    if ((body || pendingFiles.length > 0) && !requireDecryptToSend()) {
      return;
    }
    if (body && rejectIfDecryptCodeInDraft(body)) {
      return;
    }

    setError(null);
    const replyId = replyingTo?.id;
    const filesToSend = [...pendingFiles];

    if (filesToSend.length === 0) {
      // Text only: hand it to the outbox and return immediately — the composer stays usable and
      // the message is retried automatically if the connection/server is slow.
      const sealedBody = await sealOutgoingBody(body);
      if (sealedBody.length > CHAT_MESSAGE_BODY_MAX) {
        setError(chatMessageTooLongAfterSealingError(body));
        return;
      }
      setDraft('');
      stopTypingSignal();
      setReplyingTo(null);
      outbox.enqueue({
        roomId: selectedRoomId,
        channelId: selectedChannelId ?? undefined,
        replyToMessageId: replyId,
        body: sealedBody,
        displayBody: body,
      });
      // Sending advances the read cursor (WhatsApp) — atBottom effect will markRead.
      suppressMarkReadRef.current = false;
      setUnreadDivider(null);
      lastReadMarkedRef.current = null;
      setAtBottom(true);
      window.requestAnimationFrame(() => {
        composerTextareaRef.current?.focus();
        messagesEndRef.current?.scrollIntoView({behavior: 'smooth'});
      });
      return;
    }

    // Media: clear composer immediately and upload in the background so text sends
    // (outbox) are never blocked by a slow attachment.
    setDraft('');
    stopTypingSignal();
    setReplyingTo(null);
    if (filesToSend.length > 0) {
      clearPendingFiles();
    }
    suppressMarkReadRef.current = false;
    setUnreadDivider(null);
    lastReadMarkedRef.current = null;
    setAtBottom(true);
    window.requestAnimationFrame(() => {
      composerTextareaRef.current?.focus();
      messagesEndRef.current?.scrollIntoView({behavior: 'smooth'});
    });

    void (async () => {
      try {
        const caption = body ? await sealOutgoingBody(body) : undefined;
        if (caption && caption.length > CHAT_MESSAGE_BODY_MAX) {
          setError(chatMessageTooLongAfterSealingError(body));
          setDraft(body);
          setPendingFiles(filesToSend);
          return;
        }
        const results = await Promise.allSettled(
          filesToSend.map((file, index) =>
            chatApi.sendMediaMessage(
              selectedRoomId,
              file,
              index === 0 ? caption : undefined,
              index === 0 ? replyId : undefined,
              selectedChannelId ?? undefined,
            ),
          ),
        );
        const failed: File[] = [];
        results.forEach((result, index) => {
          if (result.status === 'fulfilled' && result.value.data.data) {
            const delivered = result.value.data.data;
            setApiMessages(prev =>
              prev.some(message => message.id === delivered.id) ? prev : [...prev, delivered],
            );
            return;
          }
          failed.push(filesToSend[index]!);
        });
        if (failed.length > 0) {
          setPendingFiles(failed);
          setError(
            failed.length === filesToSend.length
              ? 'Could not send media'
              : `Sent ${filesToSend.length - failed.length} of ${filesToSend.length} — rest failed`,
          );
          if (failed.length === filesToSend.length && body) {
            setDraft(body);
          }
        }
      } catch {
        setError('Could not send media');
        setPendingFiles(filesToSend);
        if (body) {
          setDraft(body);
        }
      }
    })();
  }

  function canDeleteMessage(_message: ChatMessageItem): boolean {
    return Boolean(selectedRoom);
  }

  function canDeleteForEveryone(message: ChatMessageItem): boolean {
    const role = (selectedRoom?.myRole ??
      (selectedRoom?.owner ? 'OWNER' : 'MEMBER')) as ChatMemberRole;
    return canDeleteNoteForEveryone(role, Boolean(message.ownMessage));
  }

  function canPurgeDeletedMessage(_message: ChatMessageItem): boolean {
    const role = (selectedRoom?.myRole ??
      (selectedRoom?.owner ? 'OWNER' : 'MEMBER')) as ChatMemberRole;
    return (
      showDeletedMessages &&
      Boolean(_message.deleted) &&
      canPurgeDeletedNoteFromReview(role, Boolean(selectedRoom?.owner))
    );
  }

  function canEditMessage(message: ChatMessageItem): boolean {
    return Boolean(message.ownMessage);
  }

  function startEditMessage(message: ChatMessageItem) {
    setEditingMessageId(message.id);
    setEditDraft(revealMessageBody(message));
    setReplyingTo(null);
    setError(null);
    setDraft('');
  }

  function cancelEditMessage() {
    setEditingMessageId(null);
    setEditDraft('');
  }

  async function handleSaveEdit(message?: ChatMessageItem) {
    const target = message ?? editingMessage;
    if (!selectedRoomId || !target || !canEditMessage(target)) {
      return;
    }
    const trimmed = editDraft.trim();
    const isText = !target.messageType || target.messageType === 'TEXT';
    if (isText && !trimmed) {
      setError('Message cannot be empty');
      return;
    }
    if (!requireDecryptToSend()) {
      return;
    }
    if (trimmed && rejectIfDecryptCodeInDraft(trimmed)) {
      return;
    }
    const payloadBody = await sealOutgoingBody(trimmed);
    if (payloadBody.length > CHAT_MESSAGE_BODY_MAX) {
      setError(chatMessageTooLongAfterSealingError(trimmed));
      return;
    }
    const currentDisplay = revealMessageBody(target);
    if (trimmed === currentDisplay) {
      cancelEditMessage();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const {data} = await chatApi.editMessage(selectedRoomId, target.id, payloadBody);
      const updated = data.data;
      if (updated) {
        patchMessage(target.id, updated);
        useRealtimeStore.getState().upsertLiveChatMessage(updated);
      }
      cancelEditMessage();
    } catch {
      setError('Could not edit message');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteMessage(message: ChatMessageItem, scope: 'FOR_ME' | 'FOR_EVERYONE') {
    if (!selectedRoomId || !canDeleteMessage(message)) {
      return;
    }
    if (scope === 'FOR_EVERYONE' && !canDeleteForEveryone(message)) {
      return;
    }
    setBusy(true);
    setError(null);
    const keepDeleted =
      scope === 'FOR_EVERYONE' && showDeletedMessages && Boolean(selectedRoom?.owner);
    if (scope === 'FOR_EVERYONE') {
      setApiMessages(prev =>
        prev.map(entry =>
          entry.id === message.id
            ? keepDeleted
              ? {...entry, deleted: true}
              : deletedNoticeTombstone(entry, deletedNoticeVisibleUntil())
            : entry,
        ),
      );
    } else {
      setApiMessages(prev => prev.filter(entry => entry.id !== message.id));
      removeLiveChatMessage(message.id);
    }
    try {
      await chatApi.deleteMessage(selectedRoomId, message.id, scope);
    } catch {
      setError('Could not delete message');
      void loadMessages(selectedRoomId);
    } finally {
      setBusy(false);
    }
  }

  async function handlePurgeDeletedMessage(message: ChatMessageItem) {
    if (!selectedRoomId || !canPurgeDeletedMessage(message)) {
      return;
    }
    if (
      !(await confirm({
        title: 'Remove permanently?',
        message: 'This deleted note will leave your review list and cannot be restored.',
        confirmLabel: 'Remove permanently',
        danger: true,
      }))
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setApiMessages(prev => prev.filter(entry => entry.id !== message.id));
    removeLiveChatMessage(message.id);
    try {
      await chatApi.purgeDeletedFromReview(selectedRoomId, message.id);
    } catch {
      setError('Could not remove deleted note');
      void loadMessages(selectedRoomId);
    } finally {
      setBusy(false);
    }
  }

  function startReplyMessage(message: ChatMessageItem) {
    setReplyingTo(message);
    setEditingMessageId(null);
    setEditDraft('');
    setError(null);
    window.requestAnimationFrame(() => {
      composerTextareaRef.current?.focus();
    });
  }

  function cancelReplyMessage() {
    setReplyingTo(null);
  }

  const mergeRoomMessages = useCallback((roomId: string, batch: ChatMessageItem[]) => {
    setApiMessages(prev => {
      const otherRooms = prev.filter(message => message.roomId !== roomId);
      const merged = new Map<string, ChatMessageItem>();
      for (const message of prev) {
        if (message.roomId === roomId) {
          merged.set(message.id, message);
        }
      }
      for (const message of batch) {
        merged.set(message.id, message);
      }
      return [...otherRooms, ...Array.from(merged.values())];
    });
  }, []);

  const loadOlderMessagesUntil = useCallback(
    async (roomId: string, messageId: string) => {
      const pageSize = 50;
      for (let page = 1; page < 20; page += 1) {
        const {data} = await chatApi.listMessages(
          roomId,
          page,
          pageSize,
          selectedChannelId ?? undefined,
          includeDeletedRef.current,
        );
        const batch = data.data ?? [];
        if (batch.length === 0) {
          break;
        }
        mergeRoomMessages(roomId, batch);
        if (batch.some(message => message.id === messageId)) {
          return true;
        }
        if (batch.length < pageSize) {
          break;
        }
      }
      return false;
    },
    [mergeRoomMessages, selectedChannelId],
  );

  const revealQuotedMessage = useCallback((messageId: string) => {
    highlightClearRef.current?.();
    highlightClearRef.current = null;

    const scrolled = scrollChatMessageIntoView(messagesScrollRef.current, messageId);
    if (scrolled) {
      highlightClearRef.current = flashChatMessageHighlight(messageId);
    }
  }, []);

  const scrollToMessage = useCallback(
    (messageId: string) => {
      if (!selectedRoomId) {
        return;
      }

      const messageLoaded = messages.some(message => message.id === messageId);
      const messageVisible = visibleMessages.some(message => message.id === messageId);

      if (messageLoaded && !messageVisible && searchQuery.trim()) {
        pendingScrollMessageIdRef.current = messageId;
        setSearchQuery('');
        return;
      }

      if (messageLoaded) {
        window.requestAnimationFrame(() => {
          revealQuotedMessage(messageId);
        });
        return;
      }

      pendingScrollMessageIdRef.current = messageId;
      void loadOlderMessagesUntil(selectedRoomId, messageId)
        .then(found => {
          if (!found) {
            pendingScrollMessageIdRef.current = null;
            setNotice('Original message is no longer available in these notes.');
            return;
          }
          if (pendingScrollMessageIdRef.current !== messageId) {
            return;
          }
        })
        .catch(() => {
          pendingScrollMessageIdRef.current = null;
          setError('Could not jump to the quoted message');
        });
    },
    [loadOlderMessagesUntil, messages, revealQuotedMessage, searchQuery, selectedRoomId, visibleMessages],
  );

  const scrollToFirstUnread = useCallback(() => {
    if (firstUnreadId) {
      scrollToMessage(firstUnreadId);
    }
  }, [firstUnreadId, scrollToMessage]);

  useEffect(() => {
    const messageId = pendingScrollMessageIdRef.current;
    if (!messageId || !visibleMessages.some(message => message.id === messageId)) {
      return;
    }
    pendingScrollMessageIdRef.current = null;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        revealQuotedMessage(messageId);
      });
    });
  }, [visibleMessages, revealQuotedMessage]);

  useEffect(
    () => () => {
      highlightClearRef.current?.();
    },
    [],
  );

  const patchMessageReactions = useCallback((messageId: string, reactions: ChatMessageItem['reactions']) => {
    setApiMessages(prev =>
      prev.map(message => (message.id === messageId ? {...message, reactions} : message)),
    );
    useRealtimeStore.getState().updateLiveChatMessageReactions(messageId, reactions);
  }, []);

  const handleToggleReaction = useCallback(
    (message: ChatMessageItem, emoji: string) => {
      if (!selectedRoomId || busy) {
        return;
      }
      void chatApi
        .setMessageReaction(selectedRoomId, message.id, emoji)
        .then(({data}) => {
          patchMessageReactions(message.id, data.data ?? []);
        })
        .catch(() => {
          setError('Could not update reaction');
        });
    },
    [busy, patchMessageReactions, selectedRoomId],
  );

  function handleCopyMessage(message: ChatMessageItem) {
    const text = displayMessage(message).body;
    if (!text) {
      return;
    }
    void navigator.clipboard.writeText(text).catch(() => {
      setError('Could not copy message');
    });
  }

  async function handleMarkUnread(message: ChatMessageItem) {
    if (!selectedRoomId || busy) {
      return;
    }
    lastReadMarkedRef.current = null;
    readMarkEpochRef.current += 1;
    const previousId = previousMessageId(visibleMessages, message.id);
    setReadCursor(previousId);
    setAtBottom(false);
    suppressMarkReadRef.current = true;
    const held = unreadAfterCursor(visibleMessages, previousId);
    setUnreadDivider({
      firstId: message.id,
      count: Math.max(1, held.length),
    });
    setRooms(prev =>
      prev.map(room =>
        room.id === selectedRoomId
          ? {
              ...room,
              lastReadMessageId: previousId,
              unreadCount: Math.max(1, held.length),
            }
          : room,
      ),
    );
    try {
      await chatApi.markUnread(selectedRoomId, message.id);
    } catch {
      setError('Could not mark as unread');
      void loadMessages(selectedRoomId);
      void loadRooms();
    }
  }

  function renderMessageBody(message: ChatMessageItem) {
    const shown = displayMessage(message);
    const isVoice = shown.messageType === 'AUDIO';
    const isMedia = shown.messageType === 'IMAGE' || shown.messageType === 'VIDEO';
    const showMedia =
      isMedia &&
      (message.attachmentUrl ||
        message.attachmentViewOnce ||
        message.canViewAttachment ||
        message.attachmentConsumed);
    const showVoice =
      isVoice &&
      (message.attachmentUrl ||
        message.attachmentViewOnce ||
        message.canViewAttachment ||
        message.attachmentConsumed ||
        message.attachmentMimeType);

    return (
      <>
        {message.deleted ? (
          <p className="chat-message-deleted-label">This note is deleted</p>
        ) : null}
        {showVoice ? (
          <ChatVoiceNotePlayer
            message={message}
            onConsumed={patchMessage}
            chatDecrypted={chatDecrypted}
            canDecryptRoom={canDecryptSelected}
            onRequestDecrypt={() => {
              void openDecryptDialog();
            }}
          />
        ) : null}
        {showMedia ? (
          <ChatMessageMedia
            message={message}
            onConsumed={patchMessage}
            chatDecrypted={chatDecrypted}
            canDecryptRoom={canDecryptSelected}
            onRequestDecrypt={() => {
              void openDecryptDialog();
            }}
          />
        ) : null}
        {shown.body ? (
          <ChatMessageText
            text={shown.body}
            mentionTokens={mentionTokens}
            edited={Boolean(shown.editedAt)}
            linkify={chatDecrypted}
          />
        ) : null}
        {!isMedia && !isVoice && !shown.body ? <p className="chat-message-body muted">—</p> : null}
      </>
    );
  }

  async function handleSendVoiceNote(file: File) {
    if (!selectedRoomId || isMutedInRoom) {
      return;
    }
    if (!requireDecryptToSend()) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const {data} = await chatApi.sendMediaMessage(
        selectedRoomId,
        file,
        undefined,
        replyingTo?.id,
        selectedChannelId ?? undefined,
      );
      if (data.data) {
        setApiMessages(prev =>
          prev.some(message => message.id === data.data!.id) ? prev : [...prev, data.data!],
        );
      }
      setReplyingTo(null);
      window.requestAnimationFrame(() => {
        messagesEndRef.current?.scrollIntoView({behavior: 'smooth'});
      });
    } catch {
      setError('Could not send voice note');
    } finally {
      setBusy(false);
    }
  }

  function renderMessage(message: ChatMessageItem) {
    const shown = displayMessage(message);
    const displayName = resolveChatDisplayNickname(message.senderNickname, message.senderLabel);
    const pending = Boolean(message.sendState);
    const pendingClientId = message.clientMessageId ?? undefined;
    return (
      <MessageBubble
        key={message.id}
        message={shown}
        displayName={displayName}
        senderSeed={message.senderUserId}
        ownDisplayName={ownDisplayName}
        ownSeed={ownSeed}
        highlightColor={notebookParentColorForUser(
          message.senderUserId,
          notebookColorsByUserId,
        )}
        busy={busy}
        isEditing={editingMessageId === message.id}
        canEdit={!pending && canEditMessage(message) && !message.deleted}
        canDelete={!pending && canDeleteMessage(message) && !message.deleted}
        canDeleteForEveryone={!pending && canDeleteForEveryone(message) && !message.deleted}
        canPurgeDeleted={!pending && canPurgeDeletedMessage(message)}
        swipeToReplyEnabled={!pending && workspace.isMobile && !message.deleted}
        onRetry={pending && pendingClientId ? () => outbox.retry(pendingClientId) : undefined}
        onDiscard={pending && pendingClientId ? () => outbox.discard(pendingClientId) : undefined}
        onEdit={() => startEditMessage(message)}
        onDeleteForMe={() => void handleDeleteMessage(message, 'FOR_ME')}
        onDeleteForEveryone={() => void handleDeleteMessage(message, 'FOR_EVERYONE')}
        onPurgeDeleted={() => void handlePurgeDeletedMessage(message)}
        onCopy={() => handleCopyMessage(message)}
        onReply={message.deleted || pending ? undefined : () => startReplyMessage(message)}
        onQuoteClick={scrollToMessage}
        onToggleReaction={
          message.deleted || pending ? undefined : emoji => handleToggleReaction(message, emoji)
        }
        onMarkUnread={
          message.deleted || pending ? undefined : () => void handleMarkUnread(message)
        }
        canDecryptRoom={canDecryptSelected}
        chatDecrypted={chatDecrypted}
        onDecryptChat={() => {
          void openDecryptDialog();
        }}
        onLockDecrypt={() => {
          setChatDecrypted(false);
          setRevealedBodies({});
        }}>
        {renderMessageBody(message)}
      </MessageBubble>
    );
  }

  const headerMenuActions = selectedRoom
    ? [
        ...(unreadCount > 0
          ? [
              {
                id: 'mark-read',
                label: 'Mark as read',
                disabled: busy,
                onSelect: () => catchUpRead(),
              },
            ]
          : []),
        ...(canManageMembers(myRole)
          ? [
              {
                id: 'manage-members',
                label: 'Manage members',
                disabled: busy,
                onSelect: () => setMembersDialogOpen(true),
              },
            ]
          : []),
        {
          id: 'voice-call',
          label: inCall ? 'In call' : 'Start voice call',
          disabled: busy || inCall,
          onSelect: () => void handleStartOrJoinCall('voice'),
        },
        {
          id: 'video-call',
          label: activeCall && !inCall ? 'Join video call' : inCall ? 'In video call' : 'Start video call',
          disabled: busy || inCall,
          onSelect: () => void handleStartOrJoinCall('video'),
        },
        ...(canDecryptSelected
          ? [
              chatDecrypted
                ? {
                    id: 'lock-decrypt',
                    label: 'Lock notes',
                    disabled: busy,
                    onSelect: () => {
                      setChatDecrypted(false);
                      setRevealedBodies({});
                    },
                  }
                : {
                    id: 'decrypt-chat',
                    label: 'Decrypt notes',
                    disabled: busy,
                    onSelect: () => {
                      void openDecryptDialog();
                    },
                  },
            ]
          : []),
        ...(selectedRoom.owner
          ? [
              {
                id: 'show-deleted',
                label: showDeletedMessages ? 'Hide deleted messages' : 'Show deleted messages',
                disabled: busy,
                onSelect: () => {
                  if (showDeletedMessages) {
                    setShowDeletedMessagesForOwner(false);
                    void deletedMessagesPinApi.lock().catch(() => undefined);
                    return;
                  }
                  setDeletedPinDialogOpen(true);
                },
              },
            ]
          : []),
        {
          id: 'clear-chat',
          label: 'Clear notes',
          disabled: busy,
          onSelect: () => void handleClearChat(selectedRoom.id),
        },
        ...(canClearHistoryForEveryone(myRole)
          ? [
              {
                id: 'clear-history',
                label: 'Clear history',
                disabled: busy,
                onSelect: () => void handleClearHistory(selectedRoom.id),
              },
            ]
          : []),
        ...(selectedRoom.owner
          ? [
              {
                id: 'delete',
                label: 'Delete room',
                danger: true,
                disabled: busy,
                onSelect: () => void handleDeleteRoom(selectedRoom.id),
              },
            ]
          : [
              {
                id: 'leave',
                label: 'Leave room',
                disabled: busy,
                onSelect: () => void handleLeaveRoom(selectedRoom.id),
              },
            ]),
      ]
    : [];

  const partnerPresence =
    selectedRoomId && selectedRoom && isDirectStyleRoom(selectedRoom)
      ? partnerPresenceByRoom[selectedRoomId] ?? null
      : null;
  const partnerPresenceLabel = formatPartnerPresenceLabel(partnerPresence, presenceNowMs);
  const partnerOnline = Boolean(partnerPresence && !partnerPresence.hidden && partnerPresence.online);

  const voiceChannelName = useMemo(() => {
    if (!activeCall?.channelId || !selectedRoom) {
      return null;
    }
    return (
      selectedRoom.channels?.find(channel => channel.id === activeCall.channelId)?.name ?? null
    );
  }, [activeCall?.channelId, selectedRoom]);

  const voiceOccupancy = useMemo(() => {
    const callForOccupancy =
      callSessionJoined && callSessionCall ? callSessionCall : activeCall;
    if (!callForOccupancy?.channelId) {
      return {};
    }
    return {
      [callForOccupancy.channelId]: callForOccupancy.participants?.length ?? 0,
    };
  }, [activeCall, callSessionJoined, callSessionCall]);

  useEffect(() => {
    if (callSessionJoined && callSessionRoomId === selectedRoomId && selectedRoom) {
      setCallSessionMembers(roomMembers);
      setCallSessionCanEnd(
        Boolean(
          myUserId &&
            (callSessionCall?.startedByUserId === myUserId ||
              myRole === 'OWNER' ||
              myRole === 'ADMIN'),
        ),
      );
      setCallSessionChannelName(
        isDirectStyleRoom(selectedRoom) ? selectedRoom.name : voiceChannelName,
      );
    }
  }, [
    roomMembers,
    callSessionJoined,
    callSessionRoomId,
    callSessionCall,
    selectedRoomId,
    selectedRoom,
    voiceChannelName,
    myUserId,
    myRole,
    setCallSessionMembers,
    setCallSessionCanEnd,
    setCallSessionChannelName,
  ]);

  useEffect(() => {
    if (inCall && !workspace.isMobile) {
      workspace.openInfoPanel();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inCall]);

  const renderRoomsPanel = () => (
    <ChatRoomsPanel
      rooms={rooms}
      selectedRoomId={selectedRoomId}
      selectedChannelId={selectedChannelId}
      activeVoiceChannelId={
        callSessionJoined ? callSessionChannelId ?? null : null
      }
      voiceOccupancy={voiceOccupancy}
      newRoomName={newRoomName}
      busy={busy}
      swipeEnabled={workspace.isMobile}
      showClose={!workspace.isMobile}
      onSelectTextChannel={(roomId, channelId) => selectTextChannel(roomId, channelId)}
      onSelectVoiceChannel={(roomId, channelId) => selectVoiceChannel(roomId, channelId)}
      onSelectServer={selectRoom}
      onRemoveRoom={roomId => void handleRemoveRoom(roomId)}
      onCreateChannel={(roomId, name, channelType) => void handleCreateChannel(roomId, name, channelType)}
      onClose={workspace.closeRoomsPanel}
      onNewRoomNameChange={setNewRoomName}
      onCreateRoom={handleCreateRoom}
      onInviteParents={() => setShowInvite(true)}
      onManageMembers={
        canManageMembers(myRole) ? () => setMembersDialogOpen(true) : undefined
      }
      friendsEnabled={chatFriendsEnabled}
      dmsEnabled={chatDmsEnabled}
      onConnectParent={
        chatFriendsEnabled
          ? () => {
              setConnectParentError(null);
              setConnectParentOpen(true);
            }
          : undefined
      }
      friends={chatFriendsEnabled ? friends : []}
      onSelectFriend={
        chatFriendsEnabled ? friend => void handleSelectFriend(friend) : undefined
      }
      onRemoveFriend={
        chatFriendsEnabled ? friend => void handleRemoveFriend(friend) : undefined
      }
      selfDisplayName={ownDisplayName}
      selfSeed={ownSeed}
      onOpenSelfSettings={() => navigate('/settings')}
    />
  );

  return (
    <div className={`chat-page${inCall ? ' chat-page--in-call' : ''}${chatDark ? ' chat-page--dark' : ''}`}>
      {confirmDialog}
      <ChatDecryptPinDialog
        open={decryptPinOpen}
        mode={decryptDialogMode}
        busy={busy}
        error={decryptPinError}
        onSubmit={pin => void handleUnlockDecrypt(pin)}
        onReset={newPin => void handleResetDecryptPin(newPin)}
        onForgot={() => {
          setDecryptPinError(null);
          setDecryptDialogMode('reset');
        }}
        onBackToUnlock={() => {
          setDecryptPinError(null);
          setDecryptDialogMode('unlock');
        }}
        onCancel={() => {
          setDecryptPinOpen(false);
          setDecryptPinError(null);
          setDecryptDialogMode('unlock');
        }}
      />
      <DeletedMessagesPinUnlockDialog
        open={deletedPinDialogOpen}
        onCancel={() => setDeletedPinDialogOpen(false)}
        onUnlocked={() => {
          setDeletedPinDialogOpen(false);
          setShowDeletedMessagesForOwner(true);
        }}
      />
      <ChatMembersManageDialog
        open={membersDialogOpen}
        roomName={selectedRoom?.name ?? 'Room'}
        members={roomMembers}
        myUserId={myUserId}
        myRole={myRole}
        busy={busy}
        onClose={() => setMembersDialogOpen(false)}
        onRemove={handleRemoveMember}
        onUpdate={handleUpdateMember}
        onTransferOwnership={handleTransferOwnership}
      />
      {chatFriendsEnabled ? (
        <ConnectParentModal
          open={connectParentOpen}
          busy={busy}
          error={connectParentError}
          onClose={() => {
            if (!busy) {
              setConnectParentOpen(false);
              setConnectParentError(null);
            }
          }}
          onConnect={handleConnectParent}
        />
      ) : null}
      {chatFriendsEnabled && friendRequests.length > 0 ? (
        <div className="chat-invites-banner">
          <div className="chat-invites-banner-head">
            <strong>
              {friendRequests.length} friend request
              {friendRequests.length === 1 ? '' : 's'}
            </strong>
          </div>
          <ul className="chat-invites-list">
            {friendRequests.map(request => (
              <li key={request.id} className="chat-invite-row-item">
                <div>
                  <span className="chat-invite-room">
                    {resolveChatDisplayNickname(
                      request.counterpartNickname,
                      request.counterpartLabel,
                    )}
                  </span>
                  <span className="muted tiny"> wants to be friends</span>
                </div>
                <div className="chat-invite-actions">
                  <button
                    type="button"
                    className="btn primary sm"
                    disabled={busy}
                    onClick={() => void respondFriendRequest(request.id, true)}>
                    Accept
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm"
                    disabled={busy}
                    onClick={() => void respondFriendRequest(request.id, false)}>
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {invites.length > 0 ? (
        <div className="chat-invites-banner">
          <div className="chat-invites-banner-head">
            <strong>
              {invites.length} pending invite{invites.length === 1 ? '' : 's'}
            </strong>
          </div>
          <ul className="chat-invites-list">
            {invites.map(invite => (
              <li key={invite.id} className="chat-invite-row-item">
                <div>
                  <span className="chat-invite-room">{invite.roomName}</span>
                  <span className="muted tiny">
                    {' '}
                    from{' '}
                    {resolveChatDisplayNickname(invite.inviterNickname, invite.inviterLabel)}
                  </span>
                </div>
                <div className="chat-invite-actions">
                  <button
                    type="button"
                    className="btn primary sm"
                    disabled={busy}
                    onClick={() => void respondInvite(invite.id, true)}>
                    Accept
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm"
                    disabled={busy}
                    onClick={() => void respondInvite(invite.id, false)}>
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? <div className="chat-error">{error}</div> : null}
      {notice ? <div className="chat-notice">{notice}</div> : null}

      <ChatWorkspaceLayout
        layout={workspace}
        mobileThreadVisible
        onMobileBackToApp={() => navigate('/devices', {replace: true})}
        onCloseRoomsDrawer={handleCloseRoomsDrawer}
        renderRooms={renderRoomsPanel}
        infoContext={{
          room: selectedRoom,
          members: roomMembers,
          memberPresenceByUserId: selectedRoomId
            ? memberPresenceByRoom[selectedRoomId] ?? {}
            : {},
          myUserId,
          canManageMembers: canManageMembers(myRole),
          busy,
          onInvite: () => setShowInvite(true),
          onManageMembers: () => setMembersDialogOpen(true),
          onMembersPanelShareChange: selectedRoom?.owner
            ? handleMembersPanelShareChange
            : undefined,
          callParticipants:
            callSessionJoined && callSessionRoomId === selectedRoomId
              ? callSessionCall?.participants ?? null
              : null,
          callChannelName:
            callSessionJoined && callSessionRoomId === selectedRoomId
              ? voiceChannelName || selectedRoom?.name || null
              : null,
        }}
        thread={
          <section className={`chat-thread-panel${inCall ? ' chat-thread-panel--in-call' : ''}`}>
            {!selectedRoom ? (
              <div className="chat-empty">
                {!workspace.roomsOpen && !workspace.isMobile ? (
                  <button
                    type="button"
                    className="chat-info-reopen-btn chat-rooms-reopen-btn"
                    aria-label="Show rooms panel"
                    title="Show rooms"
                    onClick={workspace.openRoomsPanel}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                      <path d="M4 6h16M4 12h16M4 18h10" />
                    </svg>
                    <span>Rooms</span>
                  </button>
                ) : null}
                {workspace.isMobile && !workspace.roomsDrawerOpen ? (
                  <button
                    type="button"
                    className="chat-info-reopen-btn chat-rooms-reopen-btn"
                    aria-label="Open rooms list"
                    title="Open rooms"
                    onClick={workspace.openRoomsDrawer}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                      <path d="M4 6h16M4 12h16M4 18h10" />
                    </svg>
                    <span>Rooms</span>
                  </button>
                ) : null}
                {!workspace.infoOpen ? (
                  <button
                    type="button"
                    className="chat-info-reopen-btn"
                    aria-label="Show parent notes help"
                    title="Parent notes help"
                    onClick={workspace.openInfoPanel}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 10v6M12 7h.01" />
                    </svg>
                    <span>Help</span>
                  </button>
                ) : null}
                <span className="chat-server-glyph chat-server-glyph--notes chat-server-glyph--lg chat-server-glyph--empty" aria-hidden>
                  <NotesServerIcon size={36} />
                </span>
                <h2>Open a notebook</h2>
                <p className="muted">
                  Pick a notebook from the list, or create one to start writing notes with another parent.
                </p>
              </div>
            ) : (
              <ChatFileDropZone
                enabled={!busy && !editingMessageId}
                onFiles={acceptPendingMediaFiles}>
                <ChatInviteBar
                  visible={showInvite}
                  identifier={inviteIdentifier}
                  busy={busy}
                  onIdentifierChange={setInviteIdentifier}
                  onSubmit={handleInvite}
                />

                <ChatHeader
                  room={selectedRoomDisplay ?? selectedRoom}
                  channelLabel={
                    isDirectStyleRoom(selectedRoom)
                      ? null
                      : inCall
                        ? voiceChannelName ?? selectedChannel?.name ?? null
                        : selectedChannel?.name ?? null
                  }
                  showInvite={showInvite}
                  busy={busy}
                  searchOpen={searchOpen}
                  menuActions={headerMenuActions}
                  infoPanelOpen={workspace.infoOpen}
                  showInfoPanelToggle={!workspace.infoOpen}
                  showRoomsPanelToggle={!workspace.isMobile && !workspace.roomsOpen}
                  onOpenRoomsPanel={workspace.openRoomsPanel}
                  showBack={workspace.isMobile}
                  onBack={handleMobileBackFromChat}
                  showRoomsMenu={workspace.isMobile}
                  onOpenRooms={workspace.openRoomsDrawer}
                  compact={workspace.isMobile}
                  onOpenInfoPanel={workspace.openInfoPanel}
                  onToggleInvite={() => setShowInvite(prev => !prev)}
                  onToggleSearch={() => setSearchOpen(prev => !prev)}
                  onOpenChatPip={
                    isMobilePipViewport()
                      ? undefined
                      : () => {
                          void openChatPip(selectedRoom.id).then(opened => {
                            if (!opened) {
                              setError('Use Chrome on this computer to float the notes.');
                            }
                          });
                        }
                  }
                  chatDark={chatDark}
                  onToggleChatDark={() => setChatDarkMode(!chatDark)}
                  onVoiceCall={() => void handleStartOrJoinCall('voice')}
                  onVideoCall={() => void handleStartOrJoinCall('video')}
                  callDisabled={inCall}
                  partnerPresenceLabel={partnerPresenceLabel}
                  partnerOnline={partnerOnline}
                />

                {inCall && callMinimized ? (
                  <div className="chat-call-connected-bar" role="status" aria-label="In call">
                    {workspace.isMobile ? (
                      <div className="chat-call-connected-nav">
                        <button
                          type="button"
                          className="chat-call-connected-nav-btn"
                          aria-label="Back to rooms"
                          title="Rooms"
                          onClick={handleMobileBackFromChat}>
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                            <path d="M15 18l-6-6 6-6" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          className="chat-call-connected-nav-btn"
                          aria-label="Open rooms drawer"
                          title="Open rooms"
                          onClick={workspace.openRoomsDrawer}>
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                            <path d="M4 6h16M4 12h16M4 18h16" />
                          </svg>
                        </button>
                      </div>
                    ) : null}
                    <button
                      type="button"
                      className="chat-call-connected-main chat-call-connected-main--button"
                      onClick={() => setCallSessionMinimized(false)}
                      title="Return to call">
                      <span className="chat-call-header-dot" aria-hidden />
                      <div className="chat-call-connected-text">
                        <strong>Connected</strong>
                        <span className="muted tiny">
                          {(isDirectStyleRoom(selectedRoom)
                            ? selectedRoom.name
                            : voiceChannelName || selectedRoom.name) ?? 'Call'}
                          {' · '}
                          click to expand
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      className="chat-call-pip-expand"
                      onClick={() => setCallSessionMinimized(false)}>
                      Expand
                    </button>
                  </div>
                ) : null}

                {activeCall &&
                !(callSessionJoined && callSessionCallId === activeCall.id) ? (
                  <div className="chat-call-banner">
                    <span>
                      Call in progress ({activeCall.participants?.length ?? 0} joined)
                    </span>
                    <button
                      type="button"
                      className="btn primary"
                      disabled={busy}
                      onClick={() => void handleStartOrJoinCall('video')}>
                      Join call
                    </button>
                  </div>
                ) : null}

                {!inCall || callMinimized ? (
                <>
                {searchOpen ? (
                  <div className="chat-search-bar">
                    <input
                      type="search"
                      placeholder="Search messages…"
                      value={searchQuery}
                      aria-label="Search messages"
                      onChange={event => setSearchQuery(event.target.value)}
                    />
                    {searchQuery ? (
                      <button
                        type="button"
                        className="btn ghost sm"
                        onClick={() => setSearchQuery('')}>
                        Clear
                      </button>
                    ) : null}
                  </div>
                ) : null}

                <div
                  className="chat-messages"
                  ref={messagesScrollRef}
                  onWheel={() => {
                    if (suppressMarkReadRef.current) {
                      suppressMarkReadRef.current = false;
                    }
                  }}
                  onTouchMove={() => {
                    if (suppressMarkReadRef.current) {
                      suppressMarkReadRef.current = false;
                    }
                  }}>
                  {chatDecrypted ? (
                    <div className="chat-decrypt-banner" role="status">
                      Notes decrypted — closes when you leave this room
                    </div>
                  ) : null}
                  {messages.length === 0 ? (
                    <EmptyChatState
                      title={
                        isDirectStyleRoom(selectedRoom)
                          ? `Start writing with ${
                              selectedRoomDisplay?.name ?? selectedRoom.name
                            }`
                          : `Start writing in ${selectedChannel?.name ?? 'general'}`
                      }
                      subtitle="Add the first note on this page, or invite another parent to the notebook."
                      avatarName={selectedRoomDisplay?.name ?? selectedRoom.name}
                      avatarSeed={selectedRoom.id}
                      showInvite={canManageMembers(myRole) || selectedRoom.owner}
                      inviteIdentifier={inviteIdentifier}
                      busy={busy}
                      onInviteIdentifierChange={setInviteIdentifier}
                      onInvite={handleInvite}
                    />
                  ) : visibleMessages.length === 0 ? (
                    <p className="chat-messages-empty muted">No messages match your search.</p>
                  ) : (
                    messageGroups.map(group => (
                      <Fragment key={group.dateKey}>
                        <DateSeparator label={group.label} />
                        {group.messages.map(message => (
                          <Fragment key={message.id}>
                            {message.id === firstUnreadId ? (
                              <UnreadSeparator
                                count={unreadCount}
                                onClick={scrollToFirstUnread}
                              />
                            ) : null}
                            {renderMessage(message)}
                          </Fragment>
                        ))}
                      </Fragment>
                    ))
                  )}
                  {pendingMessages.map(message => renderMessage(message))}
                  {footerLearningChallenge ? (
                    <LearningChallengeCard
                      key={footerLearningChallenge.id}
                      question={footerLearningChallenge}
                    />
                  ) : null}
                  <div ref={messagesEndRef} />
                </div>

                <div className="chat-compose-footer">
                {pendingFiles.length > 0 ? (
                  <div className="chat-compose-preview chat-compose-preview--multi">
                    <div className="chat-compose-preview-strip" role="list" aria-label="View-once attachments">
                      {pendingFiles.map((file, index) => {
                        const previewUrl = pendingPreviewUrls[index];
                        return (
                          <div key={`${file.name}-${file.size}-${index}`} className="chat-compose-preview-item" role="listitem">
                            {previewUrl && file.type.startsWith('video/') ? (
                              <video
                                className="chat-compose-preview-media"
                                src={previewUrl}
                                muted
                                playsInline
                                preload="metadata"
                                aria-label={file.name}
                              />
                            ) : previewUrl ? (
                              <img
                                className="chat-compose-preview-media"
                                src={previewUrl}
                                alt={file.name}
                              />
                            ) : (
                              <div className="chat-compose-preview-media chat-compose-preview-media--placeholder" />
                            )}
                            <button
                              type="button"
                              className="chat-compose-preview-remove"
                              disabled={busy}
                              aria-label={`Remove ${file.name}`}
                              onClick={() => removePendingFile(index)}>
                              ×
                            </button>
                          </div>
                        );
                      })}
                    </div>
                    <div className="chat-compose-preview-meta">
                      <span className="chat-compose-preview-name">
                        {pendingFiles.length === 1
                          ? pendingFiles[0]!.name
                          : `${pendingFiles.length} view-once photos/videos`}
                      </span>
                      <button
                        type="button"
                        className="chat-compose-preview-remove"
                        disabled={busy}
                        aria-label="Remove all attachments"
                        onClick={clearPendingFiles}>
                        ×
                      </button>
                    </div>
                  </div>
                ) : null}

                {replyingTo && !editingMessage ? (
                  <ComposerReplyBar
                    preview={
                      chatDecrypted
                        ? {
                            ...replyPreviewFromMessage(replyingTo),
                            bodyPreview: decodeChatMessagePlaintext(
                              replyPreviewFromMessage(replyingTo).bodyPreview,
                            ),
                          }
                        : replyPreviewFromMessage(replyingTo)
                    }
                    onDismiss={cancelReplyMessage}
                  />
                ) : null}

                {typingLine && !editingMessage ? (
                  <p className="chat-typing-indicator" aria-live="polite">
                    {typingLine}
                  </p>
                ) : null}

                {isMutedInRoom ? (
                  <p className="chat-muted-banner" role="status">
                    You are muted in this room. You can still read messages.
                  </p>
                ) : null}

                {editingMessage ? (
                  <EditMessageComposer
                    draft={editDraft}
                    busy={busy}
                    isText={!editingMessage.messageType || editingMessage.messageType === 'TEXT'}
                    onDraftChange={setEditDraft}
                    onSave={() => void handleSaveEdit(editingMessage)}
                    onCancel={cancelEditMessage}
                  />
                ) : (
                  <MessageComposer
                    draft={draft}
                    placeholder={
                      isMutedInRoom
                        ? 'You are muted'
                        : pendingFiles.length === 1
                          ? `Caption for ${pendingFiles[0]!.name} (optional)`
                          : pendingFiles.length > 1
                            ? `Caption for first of ${pendingFiles.length} (optional)`
                          : workspace.isMobile
                            ? 'Write a note…'
                            : 'Write a note… (@ to mention)'
                    }
                    busy={busy || isMutedInRoom}
                    canSend={!isMutedInRoom && Boolean(draft.trim() || pendingFiles.length > 0)}
                    emphasizeSend={pendingFiles.length > 0}
                    showVoiceMic={
                      !isMutedInRoom && !draft.trim() && pendingFiles.length === 0
                    }
                    members={mentionableMembers}
                    fileInputRef={composerFileInputRef}
                    textareaRef={composerTextareaRef}
                    onDraftChange={handleDraftChange}
                    onSubmit={handleSendMessage}
                    onFileSelected={handleFileSelected}
                    onPickMedia={file => acceptPendingMediaFiles([file])}
                    onSendVoiceNote={file => void handleSendVoiceNote(file)}
                    onVoiceError={message => setError(message)}
                  />
                )}
                </div>
                </>
                ) : null}
              </ChatFileDropZone>
            )}
          </section>
        }
      />
    </div>
  );
}

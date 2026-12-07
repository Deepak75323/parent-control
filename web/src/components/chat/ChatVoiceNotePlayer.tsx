import {useEffect, useRef, useState} from 'react';
import {chatApi} from '../../api/services';
import {formatVoiceNoteDuration} from '../../lib/chatVoiceNote';
import type {ChatMessageItem} from '../../types/api';

type Props = {
  message: ChatMessageItem;
  onConsumed: (messageId: string, patch: Partial<ChatMessageItem>) => void;
  chatDecrypted?: boolean;
  canDecryptRoom?: boolean;
  onRequestDecrypt?: () => void;
};

/**
 * View-once voice note: unlock decrypt, tap to listen once, then it is consumed.
 */
export function ChatVoiceNotePlayer({
  message,
  onConsumed,
  chatDecrypted = false,
  canDecryptRoom = false,
  onRequestDecrypt,
}: Props) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState(false);
  const [openedLocally, setOpenedLocally] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);

  const consumed = Boolean(message.attachmentConsumed || openedLocally);

  useEffect(() => {
    if (chatDecrypted || !blobUrl) {
      return;
    }
    URL.revokeObjectURL(blobUrl);
    setBlobUrl(null);
  }, [chatDecrypted, blobUrl]);

  useEffect(() => {
    return () => {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
      }
    };
  }, [blobUrl]);

  async function openOnce() {
    if (!chatDecrypted) {
      onRequestDecrypt?.();
      return;
    }
    if (!message.canViewAttachment || opening || blobUrl) {
      return;
    }
    setOpening(true);
    setError(false);
    try {
      const {data} = await chatApi.viewOnceAttachment(message.roomId, message.id);
      const mime = message.attachmentMimeType ?? 'audio/webm';
      const url = URL.createObjectURL(new Blob([data], {type: mime}));
      setBlobUrl(url);
      setOpenedLocally(true);
      onConsumed(message.id, {
        attachmentConsumed: true,
        canViewAttachment: false,
        attachmentUrl: null,
      });
    } catch {
      setError(true);
    } finally {
      setOpening(false);
    }
  }

  async function togglePlay() {
    const audio = audioRef.current;
    if (!audio || !blobUrl) {
      return;
    }
    if (playing) {
      audio.pause();
      setPlaying(false);
      return;
    }
    if (audio.src !== blobUrl) {
      audio.src = blobUrl;
    }
    try {
      await audio.play();
      setPlaying(true);
    } catch {
      setError(true);
    }
  }

  if (message.ownMessage) {
    return (
      <p className="chat-message-view-once muted">
        View once voice note {consumed ? '· Opened' : '· Locked until recipient unlocks'}
      </p>
    );
  }

  if (consumed && !blobUrl) {
    return <p className="chat-message-view-once muted">View once voice note · Opened</p>;
  }

  if (error) {
    return (
      <p className="chat-message-media-error muted">
        Could not play — it may have already been listened to
      </p>
    );
  }

  if (blobUrl && chatDecrypted) {
    return (
      <div className="chat-voice-note">
        <button
          type="button"
          className="chat-voice-note-play"
          aria-label={playing ? 'Pause voice note' : 'Play voice note'}
          onClick={() => void togglePlay()}>
          {playing ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M6 5h4v14H6V5zm8 0h4v14h-4V5z" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M8 5v14l11-7L8 5z" />
            </svg>
          )}
        </button>
        <div className="chat-voice-note-meta">
          <div className="chat-voice-note-wave" aria-hidden>
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          <span className="chat-voice-note-time">
            {formatVoiceNoteDuration(playing || elapsedMs > 0 ? elapsedMs : durationMs)}
            {' · once'}
          </span>
        </div>
        <audio
          ref={audioRef}
          src={blobUrl}
          preload="metadata"
          onTimeUpdate={event => setElapsedMs(event.currentTarget.currentTime * 1000)}
          onLoadedMetadata={event => setDurationMs(event.currentTarget.duration * 1000 || 0)}
          onEnded={() => {
            setPlaying(false);
            setElapsedMs(0);
          }}
          onPause={() => setPlaying(false)}
        />
      </div>
    );
  }

  if (message.canViewAttachment && !chatDecrypted) {
    return (
      <button
        type="button"
        className="chat-view-once-btn"
        disabled={!canDecryptRoom}
        onClick={() => onRequestDecrypt?.()}>
        {canDecryptRoom
          ? 'Unlock decrypt to listen once'
          : 'Decrypt required to listen'}
      </button>
    );
  }

  if (message.canViewAttachment) {
    return (
      <button
        type="button"
        className="chat-view-once-btn"
        disabled={opening}
        onClick={() => void openOnce()}>
        {opening ? 'Opening…' : 'Tap to listen once'}
      </button>
    );
  }

  return null;
}

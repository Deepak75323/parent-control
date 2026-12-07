import {
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  buildMentionCandidates,
  filterMentionCandidates,
  findActiveMentionQuery,
  insertMention,
  type MentionCandidate,
} from '../../lib/chatMentions';
import {autosizeTextarea} from '../../lib/autosizeTextarea';
import type {ChatMemberItem} from '../../types/api';
import {CHAT_MESSAGE_PLAINTEXT_MAX} from '../../lib/chatMessageLimits';
import {CHAT_MEDIA_FILE_ACCEPT} from '../../lib/chatMediaUpload';
import {insertTextAtSelection} from '../../lib/insertTextAtSelection';
import {
  CHAT_VOICE_NOTE_MAX_MS,
  formatVoiceNoteDuration,
  isVoiceNoteRecordingSupported,
  pickVoiceNoteMime,
  voiceNoteFileFromBlob,
} from '../../lib/chatVoiceNote';
import {ComposeAnchorPortal} from './ComposeAnchorPortal';
import {EmojiPicker} from './EmojiPicker';
import {MentionAutocomplete} from './MentionAutocomplete';

const COMPOSE_MAX_HEIGHT_PX = 320;

type Props = {
  draft: string;
  placeholder: string;
  busy?: boolean;
  canSend: boolean;
  formId?: string;
  emphasizeSend?: boolean;
  /** When true (no draft / pending media), show mic like WhatsApp. */
  showVoiceMic?: boolean;
  members?: ChatMemberItem[];
  fileInputRef?: RefObject<HTMLInputElement | null>;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  onDraftChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onFileSelected: (event: React.ChangeEvent<HTMLInputElement>) => void;
  /** Stage a GIF/sticker file picked from the emoji panel. */
  onPickMedia?: (file: File) => void;
  /** Send a recorded voice note immediately. */
  onSendVoiceNote?: (file: File) => void;
  onVoiceError?: (message: string) => void;
};
export function MessageComposer({
  draft,
  placeholder,
  busy = false,
  canSend,
  formId = 'chat-compose-form',
  emphasizeSend = false,
  showVoiceMic = false,
  members = [],
  fileInputRef: externalFileInputRef,
  textareaRef: externalTextareaRef,
  onDraftChange,
  onSubmit,
  onFileSelected,
  onPickMedia,
  onSendVoiceNote,
  onVoiceError,
}: Props) {
  const internalFileInputRef = useRef<HTMLInputElement>(null);
  const internalTextareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = externalFileInputRef ?? internalFileInputRef;
  const textareaRef = externalTextareaRef ?? internalTextareaRef;
  const inputWrapRef = useRef<HTMLDivElement>(null);
  const emojiButtonRef = useRef<HTMLButtonElement>(null);
  const mentionButtonRef = useRef<HTMLButtonElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const previewAudioRef = useRef<HTMLAudioElement>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [cursorPosition, setCursorPosition] = useState(0);
  const [recording, setRecording] = useState(false);
  const [recordElapsedMs, setRecordElapsedMs] = useState(0);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const voiceSupported = isVoiceNoteRecordingSupported();
  const preferMic =
    showVoiceMic &&
    voiceSupported &&
    Boolean(onSendVoiceNote) &&
    !emphasizeSend &&
    !recording &&
    !previewFile;

  const mentionCandidates = useMemo(() => buildMentionCandidates(members), [members]);

  const activeMention = useMemo(
    () => findActiveMentionQuery(draft, cursorPosition),
    [draft, cursorPosition],
  );

  const filteredMentions = useMemo(() => {
    if (!activeMention) {
      return [];
    }
    return filterMentionCandidates(mentionCandidates, activeMention.query);
  }, [activeMention, mentionCandidates]);

  const mentionOpen = Boolean(activeMention && filteredMentions.length > 0);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) {
      return;
    }
    autosizeTextarea(textarea, COMPOSE_MAX_HEIGHT_PX);
  }, [draft, textareaRef]);

  function syncCursor() {
    const textarea = textareaRef.current;
    if (!textarea) {
      return;
    }
    setCursorPosition(textarea.selectionStart ?? draft.length);
  }

  function insertAtCursor(insertion: string) {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? draft.length;
    const end = textarea?.selectionEnd ?? draft.length;
    const {nextText, cursor} = insertTextAtSelection(draft, insertion, start, end);
    onDraftChange(nextText);
    window.requestAnimationFrame(() => {
      if (!textarea) {
        return;
      }
      textarea.focus();
      textarea.setSelectionRange(cursor, cursor);
    });
  }

  function applyMention(candidate: MentionCandidate) {
    if (!activeMention) {
      return;
    }
    const {nextText, cursor} = insertMention(
      draft,
      activeMention.start,
      activeMention.end,
      candidate.token,
    );
    onDraftChange(nextText);
    setMentionIndex(0);
    window.requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) {
        return;
      }
      textarea.focus();
      textarea.setSelectionRange(cursor, cursor);
      setCursorPosition(cursor);
    });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (mentionOpen) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setMentionIndex(prev => (prev + 1) % filteredMentions.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setMentionIndex(prev => (prev - 1 + filteredMentions.length) % filteredMentions.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        const candidate = filteredMentions[mentionIndex];
        if (candidate) {
          applyMention(candidate);
        }
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        onDraftChange(draft.replace(/@[^\s@]*$/, ''));
        return;
      }
    }

    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (canSend && !busy) {
        const form = event.currentTarget.form;
        form?.requestSubmit();
      }
    }
  }

  function handleSubmit(event: FormEvent) {
    setEmojiOpen(false);
    onSubmit(event);
  }

  function insertMentionTrigger() {
    setEmojiOpen(false);
    const textarea = textareaRef.current;
    if (!textarea) {
      onDraftChange(`${draft}@`);
      setCursorPosition(draft.length + 1);
      return;
    }
    const start = textarea.selectionStart ?? draft.length;
    const end = textarea.selectionEnd ?? draft.length;
    const next = `${draft.slice(0, start)}@${draft.slice(end)}`;
    onDraftChange(next);
    window.requestAnimationFrame(() => {
      textarea.focus();
      const cursor = start + 1;
      textarea.setSelectionRange(cursor, cursor);
      setCursorPosition(cursor);
    });
  }

  function stopTracks() {
    mediaStreamRef.current?.getTracks().forEach(track => track.stop());
    mediaStreamRef.current = null;
  }

  function clearPreview() {
    previewAudioRef.current?.pause();
    setPreviewPlaying(false);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setPreviewFile(null);
  }

  function cancelRecording() {
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    chunksRef.current = [];
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.stop();
      } catch {
        /* already stopped */
      }
    }
    stopTracks();
    setRecording(false);
    setRecordElapsedMs(0);
  }

  function discardVoiceNote() {
    cancelRecording();
    clearPreview();
  }

  async function startRecording() {
    if (busy || recording || previewFile || !onSendVoiceNote) {
      return;
    }
    setEmojiOpen(false);
    clearPreview();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      mediaStreamRef.current = stream;
      const mime = pickVoiceNoteMime();
      const recorder = mime.mimeType
        ? new MediaRecorder(stream, {mimeType: mime.mimeType})
        : new MediaRecorder(stream);
      chunksRef.current = [];
      mediaRecorderRef.current = recorder;
      startedAtRef.current = Date.now();
      setRecordElapsedMs(0);
      setRecording(true);
      recorder.ondataavailable = event => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };
      recorder.start(250);
    } catch {
      stopTracks();
      setRecording(false);
      onVoiceError?.('Microphone permission is needed for voice notes');
    }
  }

  /** Stop mic capture and open review (listen / cancel / send). */
  function stopRecordingForPreview() {
    const recorder = mediaRecorderRef.current;
    if (!recorder) {
      cancelRecording();
      return;
    }
    const mime = pickVoiceNoteMime();
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, {
        type: recorder.mimeType || mime.mimeType || 'audio/webm',
      });
      chunksRef.current = [];
      mediaRecorderRef.current = null;
      stopTracks();
      setRecording(false);
      setRecordElapsedMs(0);
      if (blob.size === 0) {
        onVoiceError?.('Voice note was empty — try again');
        return;
      }
      const file = voiceNoteFileFromBlob(blob, mime);
      const url = URL.createObjectURL(blob);
      setPreviewFile(file);
      setPreviewUrl(url);
    };
    try {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    } catch {
      cancelRecording();
    }
  }

  function confirmSendVoiceNote() {
    if (!previewFile || !onSendVoiceNote || busy) {
      return;
    }
    const file = previewFile;
    clearPreview();
    onSendVoiceNote(file);
  }

  async function togglePreviewPlay() {
    const audio = previewAudioRef.current;
    if (!audio || !previewUrl) {
      return;
    }
    if (previewPlaying) {
      audio.pause();
      setPreviewPlaying(false);
      return;
    }
    if (audio.src !== previewUrl) {
      audio.src = previewUrl;
    }
    try {
      await audio.play();
      setPreviewPlaying(true);
    } catch {
      onVoiceError?.('Could not play the preview');
    }
  }

  useEffect(() => {
    if (!recording) {
      return;
    }
    const tick = window.setInterval(() => {
      const elapsed = Date.now() - startedAtRef.current;
      setRecordElapsedMs(elapsed);
      if (elapsed >= CHAT_VOICE_NOTE_MAX_MS) {
        stopRecordingForPreview();
      }
    }, 200);
    return () => window.clearInterval(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- timer only while recording
  }, [recording]);

  useEffect(() => {
    return () => {
      cancelRecording();
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (recording) {
    return (
      <div className="chat-compose chat-compose--recording" role="status" aria-live="polite">
        <button
          type="button"
          className="chat-compose-icon-btn chat-compose-icon-btn--danger"
          title="Cancel recording"
          aria-label="Cancel recording"
          onClick={discardVoiceNote}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
          </svg>
        </button>
        <div className="chat-compose-recording-status">
          <span className="chat-compose-recording-dot" aria-hidden />
          <span>{formatVoiceNoteDuration(recordElapsedMs)}</span>
          <span className="muted tiny">Recording…</span>
        </div>
        <button
          type="button"
          className="chat-compose-send chat-compose-send--active"
          title="Stop and review"
          aria-label="Stop and review voice note"
          onClick={stopRecordingForPreview}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <rect x="6" y="6" width="12" height="12" rx="2" />
          </svg>
        </button>
      </div>
    );
  }

  if (previewFile && previewUrl) {
    return (
      <div className="chat-compose chat-compose--recording" role="status" aria-live="polite">
        <button
          type="button"
          className="chat-compose-icon-btn chat-compose-icon-btn--danger"
          title="Discard voice note"
          aria-label="Discard voice note"
          disabled={busy}
          onClick={discardVoiceNote}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
          </svg>
        </button>
        <button
          type="button"
          className="chat-voice-note-play"
          title={previewPlaying ? 'Pause preview' : 'Listen to preview'}
          aria-label={previewPlaying ? 'Pause preview' : 'Listen to preview'}
          onClick={() => void togglePreviewPlay()}>
          {previewPlaying ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M6 5h4v14H6V5zm8 0h4v14h-4V5z" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M8 5v14l11-7L8 5z" />
            </svg>
          )}
        </button>
        <div className="chat-compose-recording-status">
          <span className="muted tiny">Review · then send or discard</span>
        </div>
        <button
          type="button"
          className="chat-compose-send chat-compose-send--active chat-compose-send--emphasized"
          title="Send voice note"
          aria-label="Send voice note"
          disabled={busy}
          onClick={confirmSendVoiceNote}>
          <span className="chat-compose-send-text">Send</span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M3.4 20.6l17.2-8.6L3.4 3.4l2.9 6.8 7.5 1.1-7.5 1.1-2.9 6.8z" />
          </svg>
        </button>
        <audio
          ref={previewAudioRef}
          src={previewUrl}
          preload="metadata"
          onEnded={() => setPreviewPlaying(false)}
          onPause={() => setPreviewPlaying(false)}
        />
      </div>
    );
  }

  return (
    <form id={formId} className="chat-compose" onSubmit={handleSubmit}>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={CHAT_MEDIA_FILE_ACCEPT}
        className="chat-compose-file-input"
        onChange={onFileSelected}
      />
      <button
        type="button"
        className="chat-compose-icon-btn"
        disabled={busy}
        title="Attach images or videos (view once)"
        aria-label="Attach images or videos"
        onClick={() => fileInputRef.current?.click()}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
      <div className="chat-compose-input-wrap" ref={inputWrapRef}>
        <textarea
          ref={textareaRef}
          className="chat-compose-textarea"
          placeholder={placeholder}
          value={draft}
          rows={1}
          aria-label={placeholder}
          aria-expanded={mentionOpen}
          maxLength={CHAT_MESSAGE_PLAINTEXT_MAX}
          onChange={event => {
            onDraftChange(event.target.value);
            setMentionIndex(0);
            setCursorPosition(event.target.selectionStart ?? event.target.value.length);
          }}
          onClick={syncCursor}
          onKeyUp={syncCursor}
          onSelect={syncCursor}
          onKeyDown={handleKeyDown}
        />
      </div>
      <ComposeAnchorPortal
        open={mentionOpen}
        anchorRef={inputWrapRef}
        className="chat-compose-popover">
        <MentionAutocomplete
          candidates={filteredMentions}
          activeIndex={mentionIndex}
          onSelect={applyMention}
        />
      </ComposeAnchorPortal>
      <ComposeAnchorPortal
        open={emojiOpen}
        anchorRef={inputWrapRef}
        className="chat-compose-popover">
        <EmojiPicker
          open={emojiOpen}
          ignoreCloseRef={emojiButtonRef}
          onClose={() => setEmojiOpen(false)}
          onSelect={emoji => insertAtCursor(emoji)}
          onPickMedia={onPickMedia}
        />
      </ComposeAnchorPortal>
      <button
        ref={mentionButtonRef}
        type="button"
        className="chat-compose-icon-btn"
        disabled={busy}
        title="Mention by nickname"
        aria-label="Mention by nickname"
        onClick={insertMentionTrigger}>
        <span className="chat-compose-at" aria-hidden>
          @
        </span>
      </button>
      <button
        ref={emojiButtonRef}
        type="button"
        className={['chat-compose-icon-btn', emojiOpen ? 'chat-compose-icon-btn--active' : '']
          .filter(Boolean)
          .join(' ')}
        disabled={busy}
        title="Emoji, stickers & GIFs"
        aria-label="Emoji, stickers and GIFs"
        aria-expanded={emojiOpen}
        onClick={() => setEmojiOpen(open => !open)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
          <circle cx="12" cy="12" r="9" />
          <path d="M8 14s1.5 2 4 2 4-2 4-2" />
          <circle cx="9" cy="10" r="1" fill="currentColor" stroke="none" />
          <circle cx="15" cy="10" r="1" fill="currentColor" stroke="none" />
        </svg>
      </button>
      {preferMic ? (
        <button
          type="button"
          className="chat-compose-send chat-compose-send--mic"
          disabled={busy}
          title="Record voice note"
          aria-label="Record voice note"
          onClick={() => void startRecording()}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11h-2z" />
          </svg>
        </button>
      ) : (
        <button
          type="submit"
          className={[
            'chat-compose-send',
            canSend ? 'chat-compose-send--active' : '',
            emphasizeSend ? 'chat-compose-send--emphasized' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          disabled={busy || !canSend}
          aria-label={emphasizeSend ? 'Send attachment' : 'Send message'}>
          {emphasizeSend ? <span className="chat-compose-send-text">Send</span> : null}
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M3.4 20.6l17.2-8.6L3.4 3.4l2.9 6.8 7.5 1.1-7.5 1.1-2.9 6.8z" />
          </svg>
        </button>
      )}
    </form>
  );
}

type EditComposerProps = {
  draft: string;
  busy?: boolean;
  isText: boolean;
  onDraftChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
};

export function EditMessageComposer({
  draft,
  busy = false,
  isText,
  onDraftChange,
  onSave,
  onCancel,
}: EditComposerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputWrapRef = useRef<HTMLDivElement>(null);
  const emojiButtonRef = useRef<HTMLButtonElement>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);

  function insertAtCursor(insertion: string) {
    const input = inputRef.current;
    const start = input?.selectionStart ?? draft.length;
    const end = input?.selectionEnd ?? draft.length;
    const {nextText, cursor} = insertTextAtSelection(draft, insertion, start, end);
    onDraftChange(nextText);
    window.requestAnimationFrame(() => {
      if (!input) {
        return;
      }
      input.focus();
      input.setSelectionRange(cursor, cursor);
    });
  }

  return (
    <div className="chat-compose chat-compose--editing">
      <div className="chat-compose-editing-head">
        <span className="chat-compose-editing-label">Editing message</span>
        <p className="chat-compose-editing-preview muted tiny">"{draft || '…'}"</p>
      </div>
      <div className="chat-compose-editing-row">
        <div className="chat-compose-editing-input-wrap" ref={inputWrapRef}>
          <input
            ref={inputRef}
            type="text"
            className="chat-compose-editing-input"
            value={draft}
            autoFocus
            maxLength={CHAT_MESSAGE_PLAINTEXT_MAX}
            placeholder={isText ? 'Edit message' : 'Edit caption'}
            disabled={busy}
            onChange={event => onDraftChange(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault();
                onSave();
              }
              if (event.key === 'Escape') {
                if (emojiOpen) {
                  setEmojiOpen(false);
                  return;
                }
                onCancel();
              }
            }}
          />
        </div>
        <ComposeAnchorPortal
          open={emojiOpen}
          anchorRef={inputWrapRef}
          className="chat-compose-popover">
          <EmojiPicker
            open={emojiOpen}
            ignoreCloseRef={emojiButtonRef}
            onClose={() => setEmojiOpen(false)}
            onSelect={emoji => insertAtCursor(emoji)}
          />
        </ComposeAnchorPortal>
        <button
          ref={emojiButtonRef}
          type="button"
          className={['btn ghost sm chat-compose-editing-emoji', emojiOpen ? 'active' : '']
            .filter(Boolean)
            .join(' ')}
          disabled={busy}
          aria-label="Insert emoji"
          aria-expanded={emojiOpen}
          onClick={() => setEmojiOpen(open => !open)}>
          😀
        </button>
        <button type="button" className="btn ghost sm" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn primary sm" disabled={busy} onClick={onSave}>
          Save
        </button>
      </div>
    </div>
  );
}

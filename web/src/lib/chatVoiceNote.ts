/** WhatsApp-style voice notes via MediaRecorder (mic only). */

export const CHAT_VOICE_NOTE_MAX_MS = 5 * 60 * 1000;

export type VoiceNoteMime = {
  mimeType: string;
  extension: string;
};

export function isVoiceNoteRecordingSupported(
  hasMediaRecorder = typeof MediaRecorder !== 'undefined',
  hasGetUserMedia = typeof navigator !== 'undefined'
    && Boolean(navigator.mediaDevices?.getUserMedia),
): boolean {
  return hasMediaRecorder && hasGetUserMedia;
}

export function pickVoiceNoteMime(
  isTypeSupported: (mimeType: string) => boolean = mime =>
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime),
): VoiceNoteMime {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mimeType of candidates) {
    if (isTypeSupported(mimeType)) {
      return {
        mimeType,
        extension: mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm',
      };
    }
  }
  return {mimeType: '', extension: 'webm'};
}

export function formatVoiceNoteDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec.toString().padStart(2, '0')}`;
}

export function buildVoiceNoteFileName(
  extension: string,
  now: Date = new Date(),
): string {
  const stamp = now.toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
  return `voice-note-${stamp}.${extension}`;
}

export function voiceNoteFileFromBlob(
  blob: Blob,
  mime: VoiceNoteMime,
  now: Date = new Date(),
): File {
  const type = (blob.type || mime.mimeType || 'audio/webm').split(';')[0]!.trim();
  const name = buildVoiceNoteFileName(mime.extension || 'webm', now);
  return new File([blob], name, {type, lastModified: now.getTime()});
}

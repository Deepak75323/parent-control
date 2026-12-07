export const CHAT_MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const CHAT_MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const CHAT_MAX_AUDIO_BYTES = 10 * 1024 * 1024;
/** Max view-once media files staged in the composer at once. */
export const CHAT_MAX_PENDING_MEDIA_FILES = 10;

export const CHAT_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export const CHAT_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

export const CHAT_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp3',
]);

/** Phone galleries often report non-standard MIME labels. */
const MIME_ALIASES: Record<string, string> = {
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
  'image/x-png': 'image/png',
  'video/x-m4v': 'video/mp4',
  'audio/x-m4a': 'audio/mp4',
  'audio/mp3': 'audio/mpeg',
};

const EXTENSION_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  mp3: 'audio/mpeg',
  weba: 'audio/webm',
};

const HEIC_EXTENSIONS = new Set(['heic', 'heif']);

/** Broader accept list so iOS/Android photo pickers allow multi-select. */
export const CHAT_MEDIA_FILE_ACCEPT =
  'image/*,video/*,image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime,.jpg,.jpeg,.png,.webp,.gif,.mp4,.m4v,.webm,.mov';

function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot < 0 || dot === name.length - 1) {
    return '';
  }
  return name.slice(dot + 1).toLowerCase();
}

/**
 * Resolves a canonical MIME type for chat media.
 * Phones often send `image/jpg`, an empty type, or HEIC from the gallery.
 */
export function resolveChatMediaMimeType(file: Pick<File, 'type' | 'name'>): string | null {
  const raw = (file.type || '').toLowerCase().split(';')[0]!.trim();
  if (raw === 'image/heic' || raw === 'image/heif') {
    return null;
  }
  const aliased = MIME_ALIASES[raw] ?? raw;
  if (
    CHAT_IMAGE_MIME_TYPES.has(aliased) ||
    CHAT_VIDEO_MIME_TYPES.has(aliased) ||
    CHAT_AUDIO_MIME_TYPES.has(aliased)
  ) {
    return aliased;
  }

  const ext = fileExtension(file.name);
  if (HEIC_EXTENSIONS.has(ext)) {
    return null;
  }
  // Prefer audio when the name marks a voice note (webm is otherwise video).
  if (ext === 'webm' && /voice|audio/i.test(file.name)) {
    return 'audio/webm';
  }
  return EXTENSION_MIME[ext] ?? null;
}

function isHeicLike(file: Pick<File, 'type' | 'name'>): boolean {
  const raw = (file.type || '').toLowerCase().split(';')[0]!.trim();
  if (raw === 'image/heic' || raw === 'image/heif') {
    return true;
  }
  return HEIC_EXTENSIONS.has(fileExtension(file.name));
}

function withResolvedMimeType(file: File, mime: string): File {
  const current = (file.type || '').toLowerCase().split(';')[0]!.trim();
  if (current === mime) {
    return file;
  }
  return new File([file], file.name, {type: mime, lastModified: file.lastModified});
}

export function validateChatMediaFile(file: File): string | null {
  if (isHeicLike(file)) {
    return 'HEIC photos from iPhone are not supported — use JPEG (Settings → Camera → Formats → Most Compatible), or share/export as JPG';
  }
  const mime = resolveChatMediaMimeType(file);
  if (!mime) {
    return 'Only images, videos, or voice notes (audio) are allowed';
  }
  if (CHAT_IMAGE_MIME_TYPES.has(mime)) {
    return file.size > CHAT_MAX_IMAGE_BYTES ? 'Image must be 10 MB or smaller' : null;
  }
  if (CHAT_VIDEO_MIME_TYPES.has(mime)) {
    return file.size > CHAT_MAX_VIDEO_BYTES ? 'Video must be 50 MB or smaller' : null;
  }
  if (CHAT_AUDIO_MIME_TYPES.has(mime)) {
    return file.size > CHAT_MAX_AUDIO_BYTES ? 'Voice note must be 10 MB or smaller' : null;
  }
  return 'Only images, videos, or voice notes (audio) are allowed';
}

export type AcceptChatMediaFilesResult = {
  files: File[];
  error: string | null;
};

/**
 * Validates and merges newly picked media into the composer queue.
 * Each file becomes its own view-once message on send.
 */
export function acceptChatMediaFiles(
  incoming: Iterable<File>,
  existing: readonly File[] = [],
  maxFiles = CHAT_MAX_PENDING_MEDIA_FILES,
): AcceptChatMediaFilesResult {
  const next = [...existing];
  let error: string | null = null;

  for (const file of incoming) {
    if (next.length >= maxFiles) {
      error = `You can attach up to ${maxFiles} view-once photos or videos at a time`;
      break;
    }
    const validationError = validateChatMediaFile(file);
    if (validationError) {
      error = validationError;
      continue;
    }
    if (file.size === 0) {
      error = 'Selected file is empty — pick the image again';
      continue;
    }
    const mime = resolveChatMediaMimeType(file);
    if (!mime) {
      error = 'Only images, videos, or voice notes (audio) are allowed';
      continue;
    }
    next.push(withResolvedMimeType(file, mime));
  }

  return {files: next, error};
}

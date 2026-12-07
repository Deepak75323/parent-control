import {describe, expect, it} from 'vitest';
import {
  buildVoiceNoteFileName,
  formatVoiceNoteDuration,
  isVoiceNoteRecordingSupported,
  pickVoiceNoteMime,
  voiceNoteFileFromBlob,
} from './chatVoiceNote';

describe('isVoiceNoteRecordingSupported', () => {
  it('requires MediaRecorder and getUserMedia', () => {
    expect(isVoiceNoteRecordingSupported(true, true)).toBe(true);
    expect(isVoiceNoteRecordingSupported(false, true)).toBe(false);
    expect(isVoiceNoteRecordingSupported(true, false)).toBe(false);
  });
});

describe('pickVoiceNoteMime', () => {
  it('prefers opus webm when supported', () => {
    expect(pickVoiceNoteMime(mime => mime === 'audio/webm;codecs=opus')).toEqual({
      mimeType: 'audio/webm;codecs=opus',
      extension: 'webm',
    });
  });

  it('falls back when nothing is reported as supported', () => {
    expect(pickVoiceNoteMime(() => false)).toEqual({mimeType: '', extension: 'webm'});
  });
});

describe('formatVoiceNoteDuration', () => {
  it('formats mm:ss', () => {
    expect(formatVoiceNoteDuration(0)).toBe('0:00');
    expect(formatVoiceNoteDuration(65_000)).toBe('1:05');
  });
});

describe('voiceNoteFileFromBlob', () => {
  it('builds a named audio File', () => {
    const blob = new Blob([new Uint8Array([1, 2, 3])], {type: 'audio/webm'});
    const file = voiceNoteFileFromBlob(blob, {mimeType: 'audio/webm', extension: 'webm'}, new Date('2026-01-02T03:04:05.000Z'));
    expect(file.name).toBe(buildVoiceNoteFileName('webm', new Date('2026-01-02T03:04:05.000Z')));
    expect(file.type).toBe('audio/webm');
    expect(file.size).toBe(3);
  });
});

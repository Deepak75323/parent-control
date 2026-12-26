export type PairingSetupStep = 'family-handle' | 'child-password' | 'ready';

const HANDLE_PATTERN = /^[a-z0-9]([a-z0-9._-]{1,18}[a-z0-9])?$/;
const RESERVED_HANDLES = new Set([
  'admin',
  'support',
  'system',
  'parent',
  'child',
  'api',
  'null',
  'undefined',
  'help',
  'root',
  'official',
]);

export function normalizeFamilyHandle(raw: string): string {
  return raw.trim().replace(/^@/, '').trim().toLowerCase();
}

export function nextPairingSetupStep(opts: {
  familyHandleConfigured: boolean;
  childPasswordConfigured: boolean;
  linkedDeviceCount: number;
}): PairingSetupStep {
  if (!opts.familyHandleConfigured) {
    return 'family-handle';
  }
  if (!opts.childPasswordConfigured && opts.linkedDeviceCount <= 0) {
    return 'child-password';
  }
  return 'ready';
}

export function validateFamilyHandle(raw: string): string | null {
  const handle = normalizeFamilyHandle(raw);
  if (handle.length < 3) {
    return 'Enter at least 3 characters.';
  }
  if (RESERVED_HANDLES.has(handle)) {
    return 'This family handle is reserved. Choose another.';
  }
  if (handle.length > 20 || !HANDLE_PATTERN.test(handle)) {
    return 'Use 3–20 letters, numbers, dots, underscores, or hyphens.';
  }
  return null;
}

export function validateChildLoginPassword(password: string, confirm: string): string | null {
  if (password.trim().length < 4) {
    return 'Enter at least 4 characters.';
  }
  if (password.trim() !== confirm.trim()) {
    return 'Passwords do not match.';
  }
  return null;
}

export function apiErrorMessage(err: unknown, fallback: string): string {
  const message = (err as {response?: {data?: {message?: string}}})?.response?.data?.message;
  return message?.trim() || fallback;
}

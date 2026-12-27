export const PARENT_PASSWORD_MIN_LENGTH = 6;
export const PARENT_PASSWORD_MAX_LENGTH = 64;

export function isParentPasswordValid(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= PARENT_PASSWORD_MIN_LENGTH && value.length <= PARENT_PASSWORD_MAX_LENGTH;
}

export function parentPasswordError(value: string): string | null {
  return isParentPasswordValid(value) ? null : 'Use at least 6 characters';
}

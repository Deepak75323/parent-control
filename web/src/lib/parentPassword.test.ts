import {describe, expect, it} from 'vitest';
import {isParentPasswordValid, parentPasswordError} from './parentPassword';

describe('parent password rule', () => {
  it('accepts a 6-digit PIN', () => {
    expect(isParentPasswordValid('123456')).toBe(true);
    expect(parentPasswordError('123456')).toBeNull();
  });

  it('accepts any password with at least 6 characters', () => {
    expect(isParentPasswordValid('Deep12')).toBe(true);
    expect(isParentPasswordValid('parent')).toBe(true);
  });

  it('rejects passwords shorter than 6 characters', () => {
    expect(isParentPasswordValid('12345')).toBe(false);
    expect(isParentPasswordValid('Deep1')).toBe(false);
    expect(parentPasswordError('12345')).toBe('Use at least 6 characters');
  });
});

import {describe, expect, it} from 'vitest';
import {
  nextPairingSetupStep,
  validateChildLoginPassword,
  validateFamilyHandle,
} from './pairingSetup';

describe('nextPairingSetupStep', () => {
  it('asks for a family handle before pairing', () => {
    expect(
      nextPairingSetupStep({
        familyHandleConfigured: false,
        childPasswordConfigured: false,
        linkedDeviceCount: 0,
      }),
    ).toBe('family-handle');
  });

  it('asks for the family child password after the handle is set', () => {
    expect(
      nextPairingSetupStep({
        familyHandleConfigured: true,
        childPasswordConfigured: false,
        linkedDeviceCount: 0,
      }),
    ).toBe('child-password');
  });

  it('skips password setup when devices are already linked', () => {
    expect(
      nextPairingSetupStep({
        familyHandleConfigured: true,
        childPasswordConfigured: false,
        linkedDeviceCount: 1,
      }),
    ).toBe('ready');
  });

  it('is ready when handle and password are both configured', () => {
    expect(
      nextPairingSetupStep({
        familyHandleConfigured: true,
        childPasswordConfigured: true,
        linkedDeviceCount: 0,
      }),
    ).toBe('ready');
  });
});

describe('validateFamilyHandle', () => {
  it('accepts a normal handle', () => {
    expect(validateFamilyHandle('@Mom.Sharma')).toBeNull();
  });

  it('rejects a handle shorter than 3 characters', () => {
    expect(validateFamilyHandle('ab')).toBe('Enter at least 3 characters.');
  });

  it('rejects reserved handles', () => {
    expect(validateFamilyHandle('admin')).toBe('This family handle is reserved. Choose another.');
  });
});

describe('validateChildLoginPassword', () => {
  it('accepts matching passwords of at least 4 characters', () => {
    expect(validateChildLoginPassword('family', 'family')).toBeNull();
  });

  it('rejects a short password', () => {
    expect(validateChildLoginPassword('abc', 'abc')).toBe('Enter at least 4 characters.');
  });

  it('rejects mismatched confirmation', () => {
    expect(validateChildLoginPassword('family', 'other')).toBe('Passwords do not match.');
  });
});

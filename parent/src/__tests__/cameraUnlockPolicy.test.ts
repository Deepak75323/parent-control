import {
  cameraUnlockCanEnterPassword,
  cameraUnlockNeedsFingerprintFirst,
} from '../lib/cameraUnlockPolicy';

describe('cameraUnlockPolicy', () => {
  it('requires fingerprint first only when enrolled', () => {
    expect(cameraUnlockNeedsFingerprintFirst(true)).toBe(true);
    expect(cameraUnlockNeedsFingerprintFirst(false)).toBe(false);
  });

  it('blocks password until biometric passes when fingerprint is enrolled', () => {
    expect(
      cameraUnlockCanEnterPassword({hasRegisteredFingerprint: true, biometricPassed: false}),
    ).toBe(false);
    expect(
      cameraUnlockCanEnterPassword({hasRegisteredFingerprint: true, biometricPassed: true}),
    ).toBe(true);
  });

  it('allows password immediately when no fingerprint', () => {
    expect(
      cameraUnlockCanEnterPassword({hasRegisteredFingerprint: false, biometricPassed: false}),
    ).toBe(true);
  });
});

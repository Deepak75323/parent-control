/**
 * Camera unlock policy: biometric (when enrolled) then camera password.
 * Password-only is allowed when fingerprint is unavailable / not enrolled.
 * Camera password is its own credential — never parent PIN or chat decrypt.
 */
export function cameraUnlockNeedsFingerprintFirst(hasRegisteredFingerprint: boolean): boolean {
  return hasRegisteredFingerprint;
}

export function cameraUnlockCanEnterPassword(opts: {
  hasRegisteredFingerprint: boolean;
  biometricPassed: boolean;
}): boolean {
  if (!opts.hasRegisteredFingerprint) {
    return true;
  }
  return opts.biometricPassed;
}

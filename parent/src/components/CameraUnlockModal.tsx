import React, {useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {cameraPasswordApi} from '../services/api';
import {promptParentFingerprint} from '../services/parentBiometric';
import {isCameraPasswordDigits} from '../lib/cameraPassword';
import {cameraUnlockCanEnterPassword} from '../lib/cameraUnlockPolicy';

type Props = {
  visible: boolean;
  onUnlocked: () => void;
  onCancel: () => void;
  onOpenSettings: () => void;
};

type Step = 'loading' | 'fingerprint' | 'password';

/**
 * Gate for CAMERA live view on mobile:
 * - Fingerprint first when the device can show a biometric sheet
 * - Then camera password (separate from parent PIN / chat decrypt)
 */
export function CameraUnlockModal({visible, onUnlocked, onCancel, onOpenSettings}: Props) {
  const [step, setStep] = useState<Step>('loading');
  const [requiresFingerprint, setRequiresFingerprint] = useState(false);
  const [biometricPassed, setBiometricPassed] = useState(false);
  const [passwordConfigured, setPasswordConfigured] = useState(true);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoStartedRef = useRef(false);

  useEffect(() => {
    if (!visible) {
      setStep('loading');
      setRequiresFingerprint(false);
      setBiometricPassed(false);
      setPasswordConfigured(true);
      setPin('');
      setError(null);
      setBusy(false);
      autoStartedRef.current = false;
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const {data} = await cameraPasswordApi.status();
        if (!cancelled) {
          setPasswordConfigured(Boolean(data.data?.pinConfigured));
        }
      } catch {
        if (!cancelled) {
          setPasswordConfigured(false);
        }
      }
      if (!cancelled) {
        // Always attempt biometric first; tryFingerprint falls through when unavailable.
        setStep('fingerprint');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible]);

  useEffect(() => {
    if (!visible || step !== 'fingerprint' || biometricPassed || autoStartedRef.current) {
      return;
    }
    autoStartedRef.current = true;
    void tryFingerprint();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once when fingerprint step appears
  }, [visible, step, biometricPassed]);

  async function tryFingerprint() {
    setBusy(true);
    setError(null);
    try {
      const result = await promptParentFingerprint();
      if (result === 'succeeded') {
        setRequiresFingerprint(true);
        setBiometricPassed(true);
        setStep('password');
        return;
      }
      if (result === 'unavailable') {
        setRequiresFingerprint(false);
        setBiometricPassed(true);
        setStep('password');
        return;
      }
      setRequiresFingerprint(true);
      setError('Fingerprint not verified. Tap Retry.');
    } finally {
      setBusy(false);
    }
  }

  async function tryPassword() {
    if (
      !cameraUnlockCanEnterPassword({
        hasRegisteredFingerprint: requiresFingerprint,
        biometricPassed,
      })
    ) {
      setError('Complete fingerprint first');
      setStep('fingerprint');
      autoStartedRef.current = false;
      return;
    }
    if (!isCameraPasswordDigits(pin)) {
      setError('Enter your 4–8 digit camera password');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const {data} = await cameraPasswordApi.verify(pin.trim());
      if (data.data?.verified) {
        onUnlocked();
        return;
      }
      setError('Invalid camera password');
    } catch {
      setError('Invalid camera password');
    } finally {
      setBusy(false);
    }
  }

  const needsSetup = step === 'password' && !passwordConfigured;
  const title = needsSetup
    ? 'Set a camera password first'
    : step === 'password' && biometricPassed && requiresFingerprint
      ? 'Enter camera password'
      : 'Unlock camera';
  const message = needsSetup
    ? 'Camera unlock uses its own password, not the parent password or notes decrypt code. Create one in Settings → Camera password, then come back.'
    : step === 'fingerprint'
      ? busy
        ? 'Confirm with fingerprint…'
        : 'Use fingerprint, then enter your camera password.'
      : requiresFingerprint
        ? 'Fingerprint OK. Enter your camera password to open the camera.'
        : 'Enter your camera password to open the camera.';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <Pressable style={styles.sheet} onPress={() => undefined}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
          {step === 'loading' ? (
            <ActivityIndicator color="#4f46e5" style={{marginVertical: 12}} />
          ) : null}
          {needsSetup ? (
            <View style={styles.row}>
              <Pressable style={styles.secondaryBtn} onPress={onCancel}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={styles.primaryBtn}
                onPress={() => {
                  onCancel();
                  onOpenSettings();
                }}>
                <Text style={styles.primaryBtnText}>Open settings</Text>
              </Pressable>
            </View>
          ) : null}
          {step === 'fingerprint' ? (
            <View style={styles.col}>
              {busy ? <ActivityIndicator color="#4f46e5" /> : null}
              {!busy ? (
                <Pressable
                  style={styles.primaryBtn}
                  onPress={() => {
                    autoStartedRef.current = true;
                    void tryFingerprint();
                  }}>
                  <Text style={styles.primaryBtnText}>Retry fingerprint</Text>
                </Pressable>
              ) : null}
              <Pressable style={styles.secondaryBtn} disabled={busy} onPress={onCancel}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </Pressable>
              {error ? <Text style={styles.error}>{error}</Text> : null}
            </View>
          ) : null}
          {step === 'password' && passwordConfigured ? (
            <View style={styles.col}>
              <Text style={styles.label}>Camera password</Text>
              <TextInput
                style={styles.input}
                value={pin}
                onChangeText={v => setPin(v.replace(/\D/g, '').slice(0, 8))}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={8}
                editable={!busy}
                autoFocus
                placeholder="4–8 digits"
                placeholderTextColor="#94a3b8"
              />
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <View style={styles.row}>
                {requiresFingerprint ? (
                  <Pressable
                    style={styles.secondaryBtn}
                    disabled={busy}
                    onPress={() => {
                      setBiometricPassed(false);
                      setPin('');
                      setError(null);
                      autoStartedRef.current = false;
                      setStep('fingerprint');
                    }}>
                    <Text style={styles.secondaryBtnText}>Back</Text>
                  </Pressable>
                ) : (
                  <Pressable style={styles.secondaryBtn} disabled={busy} onPress={onCancel}>
                    <Text style={styles.secondaryBtnText}>Cancel</Text>
                  </Pressable>
                )}
                <Pressable
                  style={[styles.primaryBtn, busy && styles.btnDisabled]}
                  disabled={busy}
                  onPress={() => void tryPassword()}>
                  <Text style={styles.primaryBtnText}>Unlock camera</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    gap: 10,
  },
  title: {fontSize: 18, fontWeight: '700', color: '#0f172a'},
  message: {fontSize: 14, lineHeight: 20, color: '#475569'},
  label: {fontSize: 13, fontWeight: '600', color: '#334155'},
  input: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 18,
    letterSpacing: 2,
    color: '#0f172a',
  },
  row: {flexDirection: 'row', gap: 10, marginTop: 8},
  col: {gap: 10, marginTop: 4},
  primaryBtn: {
    flex: 1,
    backgroundColor: '#4f46e5',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: {color: '#fff', fontWeight: '700', fontSize: 14},
  secondaryBtn: {
    flex: 1,
    backgroundColor: '#f1f5f9',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryBtnText: {color: '#334155', fontWeight: '600', fontSize: 14},
  btnDisabled: {opacity: 0.6},
  error: {color: '#dc2626', fontSize: 13, fontWeight: '600'},
});

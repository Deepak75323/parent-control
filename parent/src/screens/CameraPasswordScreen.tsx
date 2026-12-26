import React, {useCallback, useEffect, useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '../navigation/RootNavigator';
import {cameraPasswordApi} from '../services/api';
import {validateCameraPasswordForm} from '../lib/cameraPassword';
import {Card, FormField, HeroBlock, PrimaryBtn, ScreenShell} from '../components/AppScreen';
import {appAlert} from '../utils/appAlert';

type Props = NativeStackScreenProps<RootStackParamList, 'CameraPassword'>;

export function CameraPasswordScreen({navigation}: Props) {
  const [configured, setConfigured] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const {data} = await cameraPasswordApi.status();
      setConfigured(Boolean(data.data?.pinConfigured));
    } catch {
      appAlert('Error', 'Could not load camera password status');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onSave = async () => {
    const mode = configured ? 'change' : 'create';
    const validation = validateCameraPasswordForm(mode, {currentPin, pin, confirmPin});
    if (validation) {
      appAlert('Camera password', validation);
      return;
    }
    setSaving(true);
    try {
      if (mode === 'create') {
        await cameraPasswordApi.create(pin.trim(), confirmPin.trim());
        appAlert('Saved', 'Camera password saved');
      } else {
        await cameraPasswordApi.change(currentPin.trim(), pin.trim(), confirmPin.trim());
        appAlert('Updated', 'Camera password updated');
      }
      setConfigured(true);
      setCurrentPin('');
      setPin('');
      setConfirmPin('');
    } catch {
      appAlert(
        'Error',
        mode === 'change'
          ? 'Could not change camera password — check the current password'
          : 'Could not save camera password',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenShell backLabel="← Back to settings" onBack={() => navigation.goBack()}>
      <HeroBlock
        eyebrow="Security"
        title="Camera password"
        subtitle="Required to open camera live view. Separate from the parent password and notes decrypt code."
      />

      <Card>
        <View style={styles.statusRow}>
          <View style={[styles.badge, configured ? styles.badgeOk : styles.badgeWarn]}>
            <Text style={styles.badgeText}>
              Camera password {configured ? 'set' : 'not set'}
            </Text>
          </View>
        </View>
      </Card>

      <Card>
        {configured ? (
          <FormField
            label="Current password"
            value={currentPin}
            onChangeText={v => setCurrentPin(v.replace(/\D/g, '').slice(0, 8))}
            secureTextEntry
            keyboardType="number-pad"
            maxLength={8}
            placeholder="••••"
            style={styles.pinInput}
          />
        ) : null}
        <FormField
          label={configured ? 'New password (4–8 digits)' : 'Password (4–8 digits)'}
          value={pin}
          onChangeText={v => setPin(v.replace(/\D/g, '').slice(0, 8))}
          secureTextEntry
          keyboardType="number-pad"
          maxLength={8}
          placeholder="••••"
          style={styles.pinInput}
        />
        <FormField
          label="Confirm password"
          value={confirmPin}
          onChangeText={v => setConfirmPin(v.replace(/\D/g, '').slice(0, 8))}
          secureTextEntry
          keyboardType="number-pad"
          maxLength={8}
          placeholder="••••"
          style={styles.pinInput}
        />
        <PrimaryBtn
          title={configured ? 'Change password' : 'Set password'}
          onPress={() => void onSave()}
          loading={saving}
        />
      </Card>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  statusRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  badge: {paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999},
  badgeOk: {backgroundColor: '#dcfce7'},
  badgeWarn: {backgroundColor: '#fef3c7'},
  badgeText: {fontSize: 12, fontWeight: '700', color: '#334155'},
  pinInput: {letterSpacing: 2, fontSize: 20, textAlign: 'left'},
});

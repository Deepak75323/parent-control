import React, {useCallback, useEffect, useState} from 'react';
import {View, Text, StyleSheet, Pressable, Switch, ActivityIndicator} from 'react-native';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {useAuthStore} from '../store/authStore';
import {RootStackParamList} from '../navigation/RootNavigator';
import {Card, HeroBlock, MenuRow, ScreenShell} from '../components/AppScreen';
import {
  deviceRingApi,
  readReceiptsApi,
  sharePresenceApi,
  showTimeNotificationApi,
} from '../services/api';
import {appAlert} from '../utils/appAlert';

type Props = NativeStackScreenProps<RootStackParamList, 'Settings'>;

export function SettingsScreen({navigation}: Props) {
  const logout = useAuthStore(s => s.logout);
  const [readReceiptsEnabled, setReadReceiptsEnabled] = useState(true);
  const [receiptsLoading, setReceiptsLoading] = useState(true);
  const [receiptsBusy, setReceiptsBusy] = useState(false);
  const [sharePresenceEnabled, setSharePresenceEnabled] = useState(true);
  const [presenceLoading, setPresenceLoading] = useState(true);
  const [presenceBusy, setPresenceBusy] = useState(false);
  const [showTimeEnabled, setShowTimeEnabled] = useState(true);
  const [showTimeLoading, setShowTimeLoading] = useState(true);
  const [showTimeBusy, setShowTimeBusy] = useState(false);
  const [ringEnabled, setRingEnabled] = useState(true);
  const [ringLoading, setRingLoading] = useState(true);
  const [ringBusy, setRingBusy] = useState(false);

  const loadReadReceipts = useCallback(async () => {
    setReceiptsLoading(true);
    try {
      const {data} = await readReceiptsApi.status();
      setReadReceiptsEnabled(data.data?.enabled !== false);
    } catch {
      // Keep default On if status fails — user can still retry via toggle.
    } finally {
      setReceiptsLoading(false);
    }
  }, []);

  const loadSharePresence = useCallback(async () => {
    setPresenceLoading(true);
    try {
      const {data} = await sharePresenceApi.status();
      setSharePresenceEnabled(data.data?.enabled !== false);
    } catch {
      // Keep default On if status fails.
    } finally {
      setPresenceLoading(false);
    }
  }, []);

  const loadShowTime = useCallback(async () => {
    setShowTimeLoading(true);
    try {
      const {data} = await showTimeNotificationApi.status();
      setShowTimeEnabled(data.data?.enabled !== false);
    } catch {
      // Keep default On if status fails.
    } finally {
      setShowTimeLoading(false);
    }
  }, []);

  const loadRing = useCallback(async () => {
    setRingLoading(true);
    try {
      const {data} = await deviceRingApi.status();
      setRingEnabled(data.data?.enabled !== false);
    } catch {
      // Keep default On if status fails.
    } finally {
      setRingLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReadReceipts();
    void loadSharePresence();
    void loadShowTime();
    void loadRing();
  }, [loadReadReceipts, loadSharePresence, loadShowTime, loadRing]);

  const onToggleReadReceipts = async (next: boolean) => {
    if (receiptsBusy) {
      return;
    }
    const previous = readReceiptsEnabled;
    setReadReceiptsEnabled(next);
    setReceiptsBusy(true);
    try {
      const {data} = await readReceiptsApi.setEnabled(next);
      setReadReceiptsEnabled(data.data?.enabled !== false);
    } catch {
      setReadReceiptsEnabled(previous);
      appAlert('Couldn’t update', 'Check your connection and try again.');
    } finally {
      setReceiptsBusy(false);
    }
  };

  const onToggleSharePresence = async (next: boolean) => {
    if (presenceBusy) {
      return;
    }
    const previous = sharePresenceEnabled;
    setSharePresenceEnabled(next);
    setPresenceBusy(true);
    try {
      const {data} = await sharePresenceApi.setEnabled(next);
      setSharePresenceEnabled(data.data?.enabled !== false);
    } catch {
      setSharePresenceEnabled(previous);
      appAlert('Couldn’t update', 'Check your connection and try again.');
    } finally {
      setPresenceBusy(false);
    }
  };

  const onToggleShowTime = async (next: boolean) => {
    if (showTimeBusy) {
      return;
    }
    const previous = showTimeEnabled;
    setShowTimeEnabled(next);
    setShowTimeBusy(true);
    try {
      const {data} = await showTimeNotificationApi.setEnabled(next);
      setShowTimeEnabled(data.data?.enabled !== false);
    } catch {
      setShowTimeEnabled(previous);
      appAlert('Couldn’t update', 'Check your connection and try again.');
    } finally {
      setShowTimeBusy(false);
    }
  };

  const onToggleRing = async (next: boolean) => {
    if (ringBusy) {
      return;
    }
    const previous = ringEnabled;
    setRingEnabled(next);
    setRingBusy(true);
    try {
      const {data} = await deviceRingApi.setEnabled(next);
      setRingEnabled(data.data?.enabled !== false);
    } catch {
      setRingEnabled(previous);
      appAlert('Couldn’t update', 'Check your connection and try again.');
    } finally {
      setRingBusy(false);
    }
  };

  return (
    <ScreenShell backLabel="← Back to dashboard" onBack={() => navigation.goBack()}>
      <HeroBlock
        eyebrow="Account"
        title="Settings"
        subtitle="Manage security, billing, and account activity."
      />
      <Card style={styles.menuCard}>
        <MenuRow
          icon="@"
          title="Family handle"
          subtitle="Unique ID children use to find you"
          onPress={() => navigation.navigate('FamilyHandle')}
        />
        <MenuRow
          icon="🔑"
          title="Child login password"
          subtitle="Same password on every child phone"
          onPress={() => navigation.navigate('ChildLoginPassword')}
        />
        <MenuRow
          icon="🔒"
          title="Parent password"
          subtitle="Protects screen sharing and sensitive actions"
          onPress={() => navigation.navigate('ParentPin')}
        />
        <MenuRow
          icon="📷"
          title="Camera password"
          subtitle="Separate password for camera live view"
          onPress={() => navigation.navigate('CameraPassword')}
        />
        <View style={[styles.toggleRow, styles.toggleRowBorder]}>
          <View style={styles.toggleIconWrap}>
            <Text style={styles.toggleIcon}>✓✓</Text>
          </View>
          <View style={styles.toggleText}>
            <Text style={styles.toggleTitle}>Read receipts</Text>
            <Text style={styles.toggleSub}>
              {readReceiptsEnabled
                ? 'You and others see blue ticks when messages are read'
                : 'Blue read ticks hidden for you and others (gray still means delivered)'}
            </Text>
          </View>
          {receiptsLoading ? (
            <ActivityIndicator />
          ) : (
            <Switch
              value={readReceiptsEnabled}
              disabled={receiptsBusy}
              onValueChange={value => void onToggleReadReceipts(value)}
            />
          )}
        </View>
        <View style={[styles.toggleRow, styles.toggleRowBorder]}>
          <View style={styles.toggleIconWrap}>
            <Text style={styles.toggleIcon}>🟢</Text>
          </View>
          <View style={styles.toggleText}>
            <Text style={styles.toggleTitle}>Share presence</Text>
            <Text style={styles.toggleSub}>
              {sharePresenceEnabled
                ? 'Partner can see Online / Last seen in 2-person notebooks'
                : 'Online / Last seen hidden from notebook partners'}
            </Text>
          </View>
          {presenceLoading ? (
            <ActivityIndicator />
          ) : (
            <Switch
              value={sharePresenceEnabled}
              disabled={presenceBusy}
              onValueChange={value => void onToggleSharePresence(value)}
            />
          )}
        </View>
        <View style={[styles.toggleRow, styles.toggleRowBorder]}>
          <View style={styles.toggleIconWrap}>
            <Text style={styles.toggleIcon}>🕒</Text>
          </View>
          <View style={styles.toggleText}>
            <Text style={styles.toggleTitle}>Show time on child</Text>
            <Text style={styles.toggleSub}>
              {showTimeEnabled
                ? 'You can push a clock-time notification to child phones'
                : 'Time notifications are disabled'}
            </Text>
          </View>
          {showTimeLoading ? (
            <ActivityIndicator />
          ) : (
            <Switch
              value={showTimeEnabled}
              disabled={showTimeBusy}
              onValueChange={value => void onToggleShowTime(value)}
            />
          )}
        </View>
        <View style={[styles.toggleRow, styles.toggleRowBorder]}>
          <View style={styles.toggleIconWrap}>
            <Text style={styles.toggleIcon}>🔔</Text>
          </View>
          <View style={styles.toggleText}>
            <Text style={styles.toggleTitle}>Ring device</Text>
            <Text style={styles.toggleSub}>
              {ringEnabled
                ? 'You can play a loud find-my-phone alarm on child phones'
                : 'Ring device is disabled'}
            </Text>
          </View>
          {ringLoading ? (
            <ActivityIndicator />
          ) : (
            <Switch
              value={ringEnabled}
              disabled={ringBusy}
              onValueChange={value => void onToggleRing(value)}
            />
          )}
        </View>
        <MenuRow
          icon="💳"
          title="Subscription"
          subtitle="Plan, trial, and upgrades"
          onPress={() => navigation.navigate('Subscription')}
        />
        <MenuRow
          icon="📋"
          title="Audit log"
          subtitle="Recent account activity"
          onPress={() => navigation.navigate('AuditLog')}
        />
        <MenuRow
          icon="💬"
          title="Support"
          subtitle="Help, correlation ID, contact email"
          onPress={() => navigation.navigate('Support')}
        />
        <MenuRow
          icon="🔑"
          title="Change password"
          subtitle="Update your sign-in password"
          onPress={() => navigation.navigate('ChangePassword')}
        />
        <MenuRow
          icon="🗑️"
          title="Delete account"
          subtitle="Permanently remove your data"
          onPress={() => navigation.navigate('DeleteAccount')}
          last
        />
      </Card>
      <Pressable
        style={({pressed}) => [styles.signOut, pressed && styles.signOutPressed]}
        onPress={() => {
          void logout();
        }}>
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  menuCard: {paddingVertical: 4, paddingHorizontal: 12},
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
  },
  toggleRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e2e8f0',
  },
  toggleIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#eef2ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleIcon: {fontSize: 12, fontWeight: '800', color: '#4f46e5'},
  toggleText: {flex: 1},
  toggleTitle: {fontSize: 15, fontWeight: '600', color: '#0f172a'},
  toggleSub: {marginTop: 2, fontSize: 12, color: '#64748b', lineHeight: 16},
  signOut: {
    marginTop: 8,
    backgroundColor: '#fff',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  signOutPressed: {opacity: 0.85},
  signOutText: {color: '#dc2626', fontWeight: '700', fontSize: 15},
});

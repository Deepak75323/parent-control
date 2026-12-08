import React, {useCallback, useEffect, useState} from 'react';
import {
  Animated,
  Dimensions,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  Modal,
  ActivityIndicator,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {RootStackParamList} from '../navigation/RootNavigator';
import {
  deviceApi,
  DeviceSummary,
  childLoginPasswordApi,
  timeExtensionApi,
  TimeExtensionRequestItem,
  deviceRingApi,
  parentPinApi,
  showTimeNotificationApi,
} from '../services/api';
import {useRealtimeStore} from '../store/realtimeStore';
import {ConfirmModal, LoadingCenter} from '../components/AppScreen';
import {Colors, Typography, Spacing, Radii, Elevation, Layout} from '../theme/design';
import {useFadeSlideIn, useOpacityPulse} from '../utils/animations';
import {useFocusEffect} from '@react-navigation/native';
import {getApiErrorMessage} from '../utils/apiError';
import {
  buildStaleReadinessMessage,
  formatLastHeardAgo,
  hasAgedReadinessSnapshot,
  hasStaleGrantedReadiness,
  isDevicePresentOnline,
} from '../utils/devicePresence';
import {
  buildRemoteCameraReadinessRows,
  hasScoreReadinessMismatch,
  hasUnknownReadinessRows,
  hasUntrustedReadinessSnapshot,
  isReadinessFullyGranted,
} from '../utils/deviceReadiness';
import {mergeDeviceWithLiveStatus} from '../utils/mergeDeviceLiveStatus';
import {usePresenceClock} from '../hooks/usePresenceClock';
import {track} from '../services/telemetry';
import {TelemetryEvents} from '../services/telemetryEvents';
import {appAlert} from '../utils/appAlert';
import {DEVICE_RING_DURATION_MS} from '../utils/waitForDeviceCommand';

type Props = NativeStackScreenProps<RootStackParamList, 'DeviceDetail'>;

const {width: SW} = Dimensions.get('window');
const CONTENT_W = Math.min(SW, Layout.maxContentWidth);

function isRevoked(s?: string) {
  return (s ?? '').toUpperCase() === 'REVOKED';
}

type ReadinessRowLocal = import('../utils/deviceReadiness').ReadinessRow;

function ReadinessStatusIcon({ok}: {ok: boolean | null}) {
  if (ok === true) return <Text style={sc.readinessIconOk}>✓</Text>;
  if (ok === false) return <Text style={sc.readinessIconBad}>✕</Text>;
  return <Text style={sc.readinessIconUnknown}>?</Text>;
}

// ─── Reusable UI primitives ──────────────────────────────────────────────────

function SurfaceCard({children, style}: {children: React.ReactNode; style?: object}) {
  return <View style={[sc.surfaceCard, style]}>{children}</View>;
}

function SectionTitle({title, badge}: {title: string; badge?: string}) {
  return (
    <View style={sc.sectionTitleRow}>
      <Text style={sc.sectionTitle}>{title}</Text>
      {badge ? (
        <View style={sc.newBadge}>
          <Text style={sc.newBadgeText}>{badge}</Text>
        </View>
      ) : null}
    </View>
  );
}

// ─── Main Screen ────────────────────────────────────────────────────────────

export function DeviceDetailScreen({navigation, route}: Props) {
  const {deviceId} = route.params;
  const [device, setDevice] = useState<DeviceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [commandLoading, setCommandLoading] = useState(false);
  const [showTimeEnabled, setShowTimeEnabled] = useState(true);
  const [ringEnabled, setRingEnabled] = useState(true);
  const [ringPinVisible, setRingPinVisible] = useState(false);
  const [ringPin, setRingPin] = useState('');
  const [ringPinConfigured, setRingPinConfigured] = useState(true);
  const [ringActive, setRingActive] = useState(false);
  const [ringProgress, setRingProgress] = useState(0);
  const [ringStatusNote, setRingStatusNote] = useState<string | null>(null);
  const ringStartedAtRef = React.useRef<number | null>(null);
  const [revokeVisible, setRevokeVisible] = useState(false);
  const [revokePassword, setRevokePassword] = useState('');
  const [setupAgainVisible, setSetupAgainVisible] = useState(false);
  const [setupGenerating, setSetupGenerating] = useState(false);
  const [activePairingCode, setActivePairingCode] = useState<string | null>(null);
  const [pairingExpiresAt, setPairingExpiresAt] = useState<string | null>(null);
  const [pendingRequests, setPendingRequests] = useState<TimeExtensionRequestItem[]>([]);

  const live = useRealtimeStore(s => s.deviceStatuses[deviceId]);
  const liveAlerts = useRealtimeStore(s => s.liveAlerts);
  const deviceListVersion = useRealtimeStore(s => s.deviceListVersion);
  const setPendingPairingCode = useRealtimeStore(s => s.setPendingPairingCode);
  const pendingPairingCode = useRealtimeStore(s => s.pendingPairingCode);
  const ringEvent = useRealtimeStore(s => s.deviceRingEvents[deviceId]);
  const clearDeviceRingEvent = useRealtimeStore(s => s.clearDeviceRingEvent);
  const presenceNowMs = usePresenceClock(15_000);

  const clearRingProgress = useCallback(() => {
    ringStartedAtRef.current = null;
    setRingActive(false);
    setRingProgress(0);
  }, []);

  const beginRingProgress = useCallback(() => {
    ringStartedAtRef.current = Date.now();
    setRingActive(true);
    setRingProgress(0);
    setRingStatusNote(null);
  }, []);

  useEffect(() => {
    if (!ringActive || ringStartedAtRef.current == null) {
      return;
    }
    const startedAt = ringStartedAtRef.current;
    const tick = () => {
      const elapsed = Date.now() - startedAt;
      const pct = Math.min(100, (elapsed / DEVICE_RING_DURATION_MS) * 100);
      setRingProgress(pct);
      if (elapsed >= DEVICE_RING_DURATION_MS) {
        clearRingProgress();
      }
    };
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [ringActive, clearRingProgress]);

  useEffect(() => {
    if (!ringEvent || ringEvent.state !== 'STOPPED') {
      return;
    }
    clearRingProgress();
    if ((ringEvent.reason ?? '').toUpperCase() === 'CHILD_STOPPED') {
      setRingStatusNote('Stopped by child');
    } else {
      setRingStatusNote(null);
    }
    clearDeviceRingEvent(deviceId);
  }, [ringEvent, clearRingProgress, clearDeviceRingEvent, deviceId]);

  useEffect(() => {
    if (!pendingPairingCode) {
      setActivePairingCode(null);
      setPairingExpiresAt(null);
    }
  }, [pendingPairingCode]);

  const heroAnim = useFadeSlideIn(0);
  const dotBlink = useOpacityPulse(0.5, 1, 700);

  const loadDevice = useCallback(async () => {
    try {
      const r = await deviceApi.get(deviceId);
      setDevice(r.data.data);
    } catch {
      appAlert('Error', 'Couldn’t load this device. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [deviceId]);

  const loadRequests = useCallback(async () => {
    try {
      const r = await timeExtensionApi.listForDevice(deviceId);
      setPendingRequests((r.data.data ?? []).filter(req => req.status === 'PENDING'));
    } catch {
      setPendingRequests([]);
    }
  }, [deviceId]);

  useEffect(() => {
    void loadDevice();
    void loadRequests();
  }, [loadDevice, loadRequests, deviceListVersion]);

  useEffect(() => {
    void showTimeNotificationApi
      .status()
      .then(res => setShowTimeEnabled(res.data.data?.enabled !== false))
      .catch(() => setShowTimeEnabled(true));
    void deviceRingApi
      .status()
      .then(res => setRingEnabled(res.data.data?.enabled !== false))
      .catch(() => setRingEnabled(true));
  }, []);

  useFocusEffect(
    useCallback(() => {
      void deviceApi.wake(deviceId).catch(() => undefined);
      if (!loading) {
        void loadDevice();
        void loadRequests();
      }
    }, [deviceId, loadDevice, loadRequests, loading]),
  );

  const sendCommand = async (
    cmd: 'REVOKE_MONITORING' | 'SHOW_TIME_NOTIFICATION' | 'RING' | 'STOP_RING',
    label: string,
    password?: string,
    payload?: Record<string, unknown>,
    parentPin?: string,
  ): Promise<boolean> => {
    setCommandLoading(true);
    try {
      const sent = await deviceApi.sendCommand(deviceId, cmd, payload, parentPin, password);
      if (cmd === 'REVOKE_MONITORING') {
        track(TelemetryEvents.DEVICE_REVOKE);
        appAlert('Sent', `${label} command sent`);
        await loadDevice();
        return true;
      }

      const commandId = sent.data.data?.id;
      if (!commandId) {
        if (cmd === 'RING') {
          beginRingProgress();
        } else if (cmd === 'STOP_RING') {
          clearRingProgress();
        } else {
          appAlert('Sent', `${label} queued`);
        }
        return true;
      }
      const {
        waitForDeviceCommand,
        showTimeCommandUserMessage,
        ringCommandUserMessage,
      } = await import('../utils/waitForDeviceCommand');
      const result = await waitForDeviceCommand(async id => {
        const res = await deviceApi.getCommand(deviceId, id);
        return {
          id: res.data.data?.id ?? id,
          status: res.data.data?.status ?? 'PENDING',
          errorMessage: res.data.data?.errorMessage,
        };
      }, commandId);
      const status = (result.status ?? '').toUpperCase();
      if (cmd === 'RING' || cmd === 'STOP_RING') {
        const message = ringCommandUserMessage(result, cmd);
        if (status === 'COMPLETED') {
          if (cmd === 'RING') {
            beginRingProgress();
          } else {
            clearRingProgress();
          }
          return true;
        }
        appAlert(status === 'FAILED' ? 'Not rung' : 'Pending', message || 'Try again.');
        return false;
      }
      const message = showTimeCommandUserMessage(result);
      appAlert(
        status === 'COMPLETED' ? 'Done' : status === 'FAILED' ? 'Not shown' : 'Pending',
        message,
      );
      return status === 'COMPLETED';
    } catch (err) {
      appAlert(
        'Error',
        getApiErrorMessage(err, 'Couldn’t send that command. Check your password and try again.'),
      );
      return false;
    } finally {
      setCommandLoading(false);
    }
  };

  const sendShowTimeNotification = () => {
    void sendCommand('SHOW_TIME_NOTIFICATION', 'Show time on child');
  };

  const openRingPinDialog = () => {
    setRingPin('');
    setRingPinConfigured(true);
    setRingPinVisible(true);
    void parentPinApi
      .status()
      .then(res => {
        const configured = Boolean(res.data.data?.pinConfigured);
        setRingPinConfigured(configured);
        if (!configured) {
          setRingPinVisible(false);
          appAlert(
            'Set parent password first',
            'Go to Settings → Parent password, then try Ring device again.',
            [
              {text: 'Cancel', style: 'cancel'},
              {text: 'Open settings', onPress: () => navigation.navigate('ParentPin')},
            ],
          );
        }
      })
      .catch(() => {
        setRingPinVisible(false);
        appAlert('Error', 'Couldn’t check parent password. Try again.');
      });
  };

  const confirmStopRing = () => {
    appAlert('Stop ring?', 'Silence now?', [
      {text: 'Cancel', style: 'cancel'},
      {
        text: 'Stop',
        onPress: () => {
          void sendCommand('STOP_RING', 'Stop ring');
        },
      },
    ]);
  };

  const generateSetupPairingCode = async () => {
    setSetupGenerating(true);
    try {
      const statusResp = await childLoginPasswordApi.status();
      if (!statusResp.data.data?.configured) {
        setSetupAgainVisible(false);
        appAlert(
          'Set family password first',
          'Go to Settings → Child login password, then generate a pairing code.',
          [
            {text: 'Cancel', style: 'cancel'},
            {text: 'Open settings', onPress: () => navigation.navigate('ChildLoginPassword')},
          ],
        );
        return;
      }
      const {data: devicesBefore} = await deviceApi.list();
      const baseline = devicesBefore.data ?? [];
      const {data} = await deviceApi.createPairingCode();
      const code = data.data?.code?.trim();
      if (!code) throw new Error('Server returned an empty pairing code');
      setActivePairingCode(code);
      setPairingExpiresAt(data.data.expiresAt ?? null);
      setPendingPairingCode(code, baseline, data.data.expiresAt ?? null);
      setSetupAgainVisible(false);
      appAlert('Pairing code ready', 'Share your family child login password and this pairing code with your child.');
    } catch {
      appAlert(
        'Error',
        'Couldn’t create a pairing code. Check your connection and try again.',
      );
    } finally {
      setSetupGenerating(false);
    }
  };

  if (loading) return <LoadingCenter />;

  const status = live?.status ?? device?.status;
  const battery = live?.batteryLevel ?? device?.batteryLevel;
  const network = live?.networkType ?? device?.networkType;
  const lastSeen = live?.lastSeenAt ?? device?.lastSeenAt;
  const online = isDevicePresentOnline(status, lastSeen, presenceNowMs);
  const revoked = isRevoked(status);
  const effectiveDevice: DeviceSummary | null = device
    ? mergeDeviceWithLiveStatus(device, live)
    : null;
  const deviceName = device?.deviceName ?? 'Child Device';
  const initials = deviceName.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();

  const deviceAlerts = liveAlerts.filter(a => a.deviceId === deviceId);
  const alertCount = deviceAlerts.length + pendingRequests.length;
  const topAlert = pendingRequests[0]
    ? {title: 'Time extension request', message: `${deviceName} wants more screen time`}
    : deviceAlerts[0]
      ? {title: deviceAlerts[0].title, message: deviceAlerts[0].message ?? ''}
      : null;

  const readinessItemsRaw = effectiveDevice
    ? buildRemoteCameraReadinessRows(effectiveDevice, online)
    : [];
  const readinessItems = readinessItemsRaw;
  const readinessIssues = readinessItems.filter(item => item.ok === false);
  const readinessUnknown = hasUnknownReadinessRows(readinessItems);
  const readinessReady = isReadinessFullyGranted(readinessItems);
  const staleReadinessMessage =
    !readinessUnknown &&
    (hasStaleGrantedReadiness(online, readinessItems) ||
      hasUntrustedReadinessSnapshot(readinessItems, effectiveDevice?.readinessFailureTags) ||
      hasAgedReadinessSnapshot(online, lastSeen, readinessItems, presenceNowMs) ||
      (effectiveDevice ? hasScoreReadinessMismatch(effectiveDevice, readinessItems) : false))
      ? buildStaleReadinessMessage(lastSeen, presenceNowMs)
      : null;
  const recentChildCrash = (effectiveDevice?.readinessFailureTags ?? []).includes(
    'PROCESS_CRASH_RECENT',
  );

  const openRemoteView = (initialStream?: 'SCREEN' | 'CAMERA' | 'AUDIO') => {
    navigation.navigate('LiveMonitoring', {
      deviceId,
      initialStream: initialStream ?? 'CAMERA',
    });
  };

  const handleCamera = () => {
    openRemoteView('CAMERA');
  };

  return (
    <SafeAreaView style={sc.root} edges={['top', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor={Colors.surface} />

      {/* Sticky app bar */}
      <View style={sc.appBar}>
        <Pressable style={sc.appBarBtn} onPress={() => navigation.goBack()}>
          <Text style={sc.appBarBack}>‹</Text>
        </Pressable>
        <Text style={sc.appBarTitle} numberOfLines={1}>{deviceName}</Text>
        <Pressable style={sc.appBarBtn} onPress={() => navigation.navigate('Settings')}>
          <Text style={sc.appBarSettings}>⚙</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[sc.scroll, {maxWidth: CONTENT_W, alignSelf: 'center', width: '100%'}]}
        showsVerticalScrollIndicator={false}>

        {revoked ? (
          <>
            <View style={sc.revokedBanner}>
              <Text style={sc.revokedBannerTitle}>Monitoring revoked</Text>
              <Text style={sc.revokedBannerBody}>
                Monitoring has stopped on this device. Generate a new pairing code so your child can set up again.
              </Text>
            </View>
            {activePairingCode ? (
              <SurfaceCard style={sc.revokedCard}>
                <Text style={sc.pairingLabel}>Active pairing code</Text>
                <Text style={sc.pairingCode}>{activePairingCode}</Text>
                <Text style={sc.pairingHint}>
                  Child steps: open Clock Time → enter parent password → complete permissions → enter this code.
                  {pairingExpiresAt ? ` Expires ${new Date(pairingExpiresAt).toLocaleTimeString()}.` : ' Expires in 15 minutes.'}
                </Text>
              </SurfaceCard>
            ) : (
              <Pressable style={sc.setupAgainBtn} onPress={() => setSetupAgainVisible(true)}>
                <Text style={sc.setupAgainTitle}>Set up again</Text>
                <Text style={sc.setupAgainSub}>Generate pairing code and child password</Text>
              </Pressable>
            )}
            <View style={sc.section}>
              <SectionTitle title="Device Details" />
              <SurfaceCard>
                {[
                  {icon: '📶', label: 'Network', value: network ?? '—'},
                  {icon: '🛡', label: 'Protection', value: device?.protectionLevel ?? 'Standard'},
                  ...(lastSeen ? [{icon: '🕐', label: 'Last Check-in', value: new Date(lastSeen).toLocaleString()}] : []),
                ].map((row, i, arr) => (
                  <View key={row.label} style={[sc.detailRow, i === arr.length - 1 && sc.detailRowLast]}>
                    <Text style={sc.detailIcon}>{row.icon}</Text>
                    <Text style={sc.detailLabel}>{row.label}</Text>
                    <Text style={sc.detailValue}>{row.value}</Text>
                  </View>
                ))}
              </SurfaceCard>
            </View>
          </>
        ) : (
          <>
            {/* Premium hero card */}
            <Animated.View style={[sc.heroCard, heroAnim]}>
              <View style={sc.heroGradientBase} />
              <View style={sc.heroGradientOverlay} />
              <View style={sc.heroDeco} />

              <View style={sc.heroTop}>
                <View style={sc.heroIdentity}>
                  <View style={sc.heroAvatar}>
                    <Text style={sc.heroAvatarText}>{initials}</Text>
                  </View>
                  <View style={sc.heroIdentityText}>
                    <Text style={sc.heroName} numberOfLines={1}>
                      {deviceName}
                    </Text>
                    <View style={sc.heroStatusRow}>
                      <Animated.View style={[sc.onlineDot, online && {opacity: dotBlink}]} />
                      <Text style={sc.heroStatusText}>{online ? 'Online' : 'Offline'}</Text>
                    </View>
                  </View>
                </View>
                <View style={sc.heroMeta}>
                  <View style={sc.heroMetaIcons}>
                    {network ? <Text style={sc.heroMetaIcon}>📶</Text> : null}
                    {battery != null ? <Text style={sc.heroMetaIcon}>🔋</Text> : null}
                    {battery != null ? <Text style={sc.heroMetaValue}>{battery}%</Text> : null}
                  </View>
                  {lastSeen ? (
                    <Text style={sc.heroLastSeen} numberOfLines={1}>
                      Last seen {new Date(lastSeen).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}
                    </Text>
                  ) : null}
                </View>
              </View>

              <View style={sc.heroActions}>
                <Pressable style={sc.heroActionBtn} onPress={handleCamera}>
                  <Text style={sc.heroActionIcon}>📷</Text>
                  <Text style={sc.heroActionLabel}>Camera</Text>
                </Pressable>
              </View>
            </Animated.View>

            {/* Alerts */}
            {topAlert ? (
              <View style={sc.section}>
                <SectionTitle title="Alerts" badge={alertCount > 0 ? `${alertCount} NEW` : undefined} />
                <Pressable onPress={() => navigation.navigate('Alerts')}>
                  <SurfaceCard style={sc.alertCard}>
                    <View style={sc.alertIconWrap}>
                      <Text style={sc.alertIcon}>📲</Text>
                    </View>
                    <View style={sc.alertBody}>
                      <Text style={sc.alertTitle}>{topAlert.title}</Text>
                      <Text style={sc.alertMessage}>{topAlert.message}</Text>
                    </View>
                    <Text style={sc.alertChevron}>›</Text>
                  </SurfaceCard>
                </Pressable>
              </View>
            ) : null}

            {/* Remote camera readiness */}
            {device ? (
              <View style={sc.section}>
                <View style={sc.sectionTitleRow}>
                  <Text style={sc.sectionTitle}>Remote Camera Readiness</Text>
                  {readinessReady ? (
                    <View style={sc.statusChipReady}>
                      <Text style={sc.statusChipText}>Ready</Text>
                    </View>
                  ) : readinessIssues.length > 0 ? (
                    <View style={[sc.setupPill, sc.readinessIssuePill]}>
                      <Text style={sc.readinessIssuePillText}>{readinessIssues.length} to fix</Text>
                    </View>
                  ) : readinessUnknown ? (
                    <View style={[sc.setupPill, sc.readinessPendingPill]}>
                      <Text style={sc.readinessPendingPillText}>Checking…</Text>
                    </View>
                  ) : null}
                </View>

                {recentChildCrash ? (
                  <View style={sc.crashAlert}>
                    <View style={sc.crashAlertIcon}>
                      <Text style={{fontSize: 18}}>⚠️</Text>
                    </View>
                    <View style={sc.crashAlertBody}>
                      <Text style={sc.crashAlertTitle}>Clock Time crashed recently</Text>
                      <Text style={sc.crashAlertSub}>
                        The child app stopped unexpectedly in the last 24 hours. Open Clock Time on
                        the child phone and leave Autostart enabled so monitoring can recover.
                      </Text>
                    </View>
                  </View>
                ) : null}

                {staleReadinessMessage ? (
                  <View style={sc.staleAlert}>
                    <View style={sc.staleAlertIcon}>
                      <Text style={{fontSize: 18}}>ℹ️</Text>
                    </View>
                    <View style={sc.staleAlertBody}>
                      <Text style={sc.staleAlertTitle}>Status may be outdated</Text>
                      <Text style={sc.staleAlertSub}>{staleReadinessMessage}</Text>
                    </View>
                  </View>
                ) : null}

                {readinessIssues.length > 0 ? (
                  <View style={sc.permAlert}>
                    <View style={sc.permAlertIcon}>
                      <Text style={{fontSize: 18}}>⚠</Text>
                    </View>
                    <View style={sc.permAlertBody}>
                      <Text style={sc.permAlertTitle}>Setup needed on child phone</Text>
                      <Text style={sc.permAlertSub}>
                        Remote camera may fail after long idle until these items are fixed on the device.
                      </Text>
                    </View>
                  </View>
                ) : null}

                <SurfaceCard>
                  {readinessItems.map((item, index) => (
                    <View
                      key={item.key}
                      style={[
                        sc.readinessRow,
                        index === readinessItems.length - 1 && sc.detailRowLast,
                      ]}>
                      <ReadinessStatusIcon ok={item.ok} />
                      <View style={sc.readinessBody}>
                        <Text style={sc.readinessLabel}>{item.label}</Text>
                        {item.ok === false ? (
                          <Text style={sc.readinessHint}>{item.fixHint}</Text>
                        ) : item.ok === null ? (
                          <Text style={sc.readinessHintMuted}>
                            {online
                              ? 'Syncing permission status from child phone…'
                              : 'Waiting for next child heartbeat…'}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  ))}
                  {effectiveDevice?.deviceReadinessScore != null ? (
                    <Text style={sc.readinessScore}>
                      Device readiness score: {effectiveDevice.deviceReadinessScore}/100
                      {effectiveDevice.oemVendor ? ` · ${effectiveDevice.oemVendor}` : ''}
                    </Text>
                  ) : null}
                </SurfaceCard>
              </View>
            ) : null}

            {/* Live view — screen, camera, or one-way listen */}
            <View style={sc.section}>
              <Text style={sc.sectionTitle}>Live View</Text>
              <View style={sc.liveTilesRow}>
                <Pressable
                  style={[sc.liveTile, sc.liveTileScreen]}
                  onPress={() => openRemoteView('SCREEN')}>
                  <Text style={sc.liveTileIcon}>📺</Text>
                  <Text style={sc.liveTileLabel}>Screen</Text>
                  <Text style={sc.liveTileSub}>Remote view</Text>
                </Pressable>
                <Pressable
                  style={[sc.liveTile, sc.liveTileCamera]}
                  onPress={() => openRemoteView('CAMERA')}>
                  <Text style={sc.liveTileIcon}>📷</Text>
                  <Text style={sc.liveTileLabelOnDark}>Camera</Text>
                  <Text style={sc.liveTileSubOnDark}>Remote view</Text>
                </Pressable>
                <Pressable
                  style={[sc.liveTile, sc.liveTileAudio]}
                  onPress={() => openRemoteView('AUDIO')}>
                  <Text style={sc.liveTileIcon}>🎧</Text>
                  <Text style={sc.liveTileLabelOnDark}>Audio</Text>
                  <Text style={sc.liveTileSubOnDark}>One-way listen</Text>
                </Pressable>
              </View>
            </View>

            {showTimeEnabled || ringEnabled ? (
              <View style={sc.section}>
                <Text style={sc.sectionTitle}>Quick actions</Text>
                {showTimeEnabled ? (
                  <Pressable
                    style={[sc.quickActionBtn, commandLoading && {opacity: 0.7}]}
                    onPress={sendShowTimeNotification}
                    disabled={commandLoading || revoked}>
                    <Text style={sc.quickActionIcon}>🕐</Text>
                    <View style={sc.quickActionTextCol}>
                      <Text style={sc.quickActionLabel}>Show time on child</Text>
                      <Text style={sc.quickActionSub}>
                        Posts a notification on the child phone with its local clock time
                      </Text>
                    </View>
                  </Pressable>
                ) : null}
                {ringEnabled ? (
                  <>
                    <Pressable
                      style={[
                        sc.quickActionBtn,
                        showTimeEnabled ? {marginTop: 10} : null,
                        commandLoading && {opacity: 0.7},
                      ]}
                      onPress={openRingPinDialog}
                      disabled={commandLoading || revoked}>
                      <Text style={sc.quickActionIcon}>🔔</Text>
                      <View style={sc.quickActionTextCol}>
                        <Text style={sc.quickActionLabel}>Ring device</Text>
                        <Text style={sc.quickActionSub}>
                          Requires parent password · loud alarm on the child phone (~30s)
                        </Text>
                      </View>
                    </Pressable>
                    <Pressable
                      style={[sc.quickActionBtn, {marginTop: 10}, commandLoading && {opacity: 0.7}]}
                      onPress={confirmStopRing}
                      disabled={commandLoading || revoked}>
                      <Text style={sc.quickActionIcon}>🔕</Text>
                      <View style={sc.quickActionTextCol}>
                        <Text style={sc.quickActionLabel}>Stop ring</Text>
                        <Text style={sc.quickActionSub}>Silence an alarm already playing</Text>
                      </View>
                    </Pressable>
                    {ringActive ? (
                      <View style={sc.ringProgressWrap}>
                        <View style={sc.ringProgressTrack}>
                          <View style={[sc.ringProgressFill, {width: `${ringProgress}%`}]} />
                        </View>
                      </View>
                    ) : null}
                    {ringStatusNote ? (
                      <Text style={sc.ringStatusNote}>{ringStatusNote}</Text>
                    ) : null}
                  </>
                ) : null}
              </View>
            ) : null}

            <View style={sc.section}>
              <SectionTitle title="Device Details" />
              <SurfaceCard>
                {[
                  {icon: '📶', label: 'Network', value: network ?? '—'},
                  ...(lastSeen ? [{icon: '🕐', label: 'Last Check-in', value: new Date(lastSeen).toLocaleString()}] : []),
                ].map((row, i, arr) => (
                  <View key={row.label} style={[sc.detailRow, i === arr.length - 1 && sc.detailRowLast]}>
                    <Text style={sc.detailIcon}>{row.icon}</Text>
                    <Text style={sc.detailLabel}>{row.label}</Text>
                    <Text style={sc.detailValue}>{row.value}</Text>
                  </View>
                ))}
              </SurfaceCard>
            </View>

            {/* Revoke */}
            <View style={sc.section}>
              <Pressable
                style={sc.revokeBtn}
                onPress={() => {
                  setRevokePassword('');
                  setRevokeVisible(true);
                }}
                disabled={commandLoading}>
                <Text style={sc.revokeIcon}>⚠</Text>
                <Text style={sc.revokeText}>Revoke Monitoring</Text>
              </Pressable>
              <Text style={sc.revokeHint}>
                Stops monitoring on this phone and frees its plan seat so you can pair another child
                device. Re-pair this same phone later with a new pairing code if needed.
              </Text>
            </View>
          </>
        )}

        <View style={{height: Layout.sectionGap}} />
      </ScrollView>

      <Modal visible={setupAgainVisible} transparent animationType="fade">
        <View style={sc.modalBackdrop}>
          <View style={sc.modalCard}>
            <Text style={sc.modalTitle}>Set up again</Text>
            <Text style={sc.modalBody}>
              Generate a new pairing code. Your child uses your family child login password first, then this code.
            </Text>
            <Pressable
              style={[sc.modalPrimary, setupGenerating && {opacity: 0.7}]}
              onPress={() => void generateSetupPairingCode()}
              disabled={setupGenerating}>
              {setupGenerating ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={sc.modalPrimaryText}>Generate pairing code</Text>
              )}
            </Pressable>
            <Pressable onPress={() => navigation.navigate('ChildLoginPassword')}>
              <Text style={sc.modalLink}>Change family password</Text>
            </Pressable>
            <Pressable onPress={() => setSetupAgainVisible(false)}>
              <Text style={sc.modalCancel}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <ConfirmModal
        visible={ringPinVisible && ringPinConfigured}
        title="Ring device"
        body="Enter your parent password to play a loud alarm on the child phone."
        confirmLabel="Ring"
        loading={commandLoading}
        passwordValue={ringPin}
        onPasswordChange={setRingPin}
        passwordPlaceholder="Parent password"
        onCancel={() => {
          setRingPinVisible(false);
          setRingPin('');
        }}
        onConfirm={async () => {
          const pin = ringPin.trim();
          if (!pin) {
            appAlert('Password required', 'Enter your parent password to ring the device.');
            return;
          }
          const ok = await sendCommand('RING', 'Ring device', undefined, undefined, pin);
          if (ok) {
            setRingPinVisible(false);
            setRingPin('');
          }
        }}
      />

      <ConfirmModal
        visible={revokeVisible}
        title="Revoke monitoring"
        body="This stops all monitoring, clears consent on the child device, and frees this plan seat. Confirm with your account password."
        confirmLabel="Revoke"
        danger
        loading={commandLoading}
        passwordValue={revokePassword}
        onPasswordChange={setRevokePassword}
        passwordPlaceholder="Account password"
        onCancel={() => {
          setRevokeVisible(false);
          setRevokePassword('');
        }}
        onConfirm={async () => {
          const password = revokePassword.trim();
          if (!password) {
            appAlert('Password required', 'Enter your account password to revoke monitoring.');
            return;
          }
          const ok = await sendCommand('REVOKE_MONITORING', 'Revoke monitoring', password);
          if (ok) {
            setRevokeVisible(false);
            setRevokePassword('');
          }
        }}
      />
    </SafeAreaView>
  );
}

const sc = StyleSheet.create({
  root: {flex: 1, backgroundColor: Colors.background},

  // App bar — 64px, 24px horizontal padding
  appBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Layout.screenPadding,
    height: Layout.appBarHeight,
    backgroundColor: Colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  appBarBtn: {width: Layout.touchTargetMin, height: Layout.touchTargetMin, alignItems: 'center', justifyContent: 'center'},
  appBarBack: {fontSize: 28, color: Colors.primaryContainer, fontWeight: '600', lineHeight: 32},
  appBarTitle: {...Typography.sectionTitle, flex: 1, textAlign: 'center', marginHorizontal: Spacing.sm},
  appBarSettings: {fontSize: 20, color: Colors.textSecondary},

  // 24px screen padding, 40px section rhythm
  scroll: {
    paddingHorizontal: Layout.screenPadding,
    paddingTop: Layout.gutter,
    gap: Layout.sectionGap,
  },

  // Cards — 24px radius, 24px padding, 1px border
  surfaceCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Layout.gutter,
    ...Elevation.card,
  },

  // Section — 16px between title and content (space-y-4)
  section: {gap: Layout.componentInternal},
  sectionTitleRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  sectionTitle: {...Typography.sectionTitle},
  newBadge: {backgroundColor: Colors.error, borderRadius: Radii.pill, paddingHorizontal: Spacing.sm, paddingVertical: 2},
  newBadgeText: {color: '#fff', fontSize: 10, fontWeight: '700'},

  // Hero — 256px, 24px padding, 12px action buttons
  heroCard: {
    height: Layout.heroHeight,
    borderRadius: Radii.xl,
    padding: Layout.gutter,
    overflow: 'hidden',
    justifyContent: 'space-between',
    ...Elevation.hero,
  },
  heroGradientBase: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Colors.primaryContainer,
  },
  heroGradientOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: '40%',
    backgroundColor: Colors.accent,
    opacity: 0.85,
  },
  heroDeco: {
    position: 'absolute',
    width: 192,
    height: 192,
    borderRadius: 96,
    backgroundColor: 'rgba(255,255,255,0.1)',
    top: -48,
    right: -48,
  },
  heroTop: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', zIndex: 1, gap: Spacing.md},
  heroIdentity: {flexDirection: 'row', alignItems: 'center', gap: Layout.componentInternal, flex: 1, minWidth: 0},
  heroIdentityText: {flex: 1, minWidth: 0},
  heroAvatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.3)',
    backgroundColor: Colors.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  heroAvatarText: {fontSize: 22, fontWeight: '700', color: Colors.primaryContainer},
  heroName: {...Typography.largeTitle, color: '#fff'},
  heroStatusRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.half},
  onlineDot: {width: Spacing.sm, height: Spacing.sm, borderRadius: Radii.xs, backgroundColor: Colors.tertiaryFixed},
  heroStatusText: {...Typography.smallLabel, color: 'rgba(255,255,255,0.8)'},
  heroMeta: {alignItems: 'flex-end', gap: Spacing.half, flexShrink: 0, maxWidth: '42%'},
  heroMetaIcons: {flexDirection: 'row', alignItems: 'center', gap: 6},
  heroMetaIcon: {fontSize: 14, color: 'rgba(255,255,255,0.9)'},
  heroMetaValue: {...Typography.smallLabel, color: 'rgba(255,255,255,0.9)'},
  heroLastSeen: {...Typography.smallLabel, color: 'rgba(255,255,255,0.6)', textAlign: 'right'},
  heroActions: {flexDirection: 'row', gap: Spacing.md, zIndex: 1},
  heroActionBtn: {
    flex: 1,
    minHeight: Layout.touchTargetMin,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: Radii.md,
    paddingVertical: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  heroActionIcon: {fontSize: 18},
  heroActionLabel: {...Typography.cardTitle, color: '#fff'},

  // Permission alert — 16px internal
  permAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.warningLight,
    borderRadius: Radii.md,
    padding: Layout.componentInternal,
    borderLeftWidth: 3,
    borderLeftColor: Colors.warning,
  },
  permAlertIcon: {width: 36, height: 36, borderRadius: Radii.sm, backgroundColor: '#FDE68A', alignItems: 'center', justifyContent: 'center', marginRight: Spacing.sm},
  permAlertBody: {flex: 1},
  permAlertTitle: {fontSize: 13, fontWeight: '700', color: Colors.warning},
  permAlertSub: {fontSize: 12, color: '#92400E', marginTop: 1},
  permAlertBtn: {backgroundColor: Colors.warning, borderRadius: Radii.sm, paddingHorizontal: Spacing.md, paddingVertical: 6},
  permAlertBtnText: {fontSize: 12, fontWeight: '800', color: '#fff'},

  staleAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: Radii.md,
    padding: Layout.componentInternal,
    borderLeftWidth: 3,
    borderLeftColor: Colors.primary,
    marginBottom: Spacing.sm,
  },
  staleAlertIcon: {
    width: 36,
    height: 36,
    borderRadius: Radii.sm,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.sm,
  },
  staleAlertBody: {flex: 1},
  staleAlertTitle: {fontSize: 13, fontWeight: '700', color: Colors.primary},
  staleAlertSub: {fontSize: 12, color: '#1E3A8A', marginTop: 1, lineHeight: 17},

  crashAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderRadius: Radii.md,
    padding: Layout.componentInternal,
    borderLeftWidth: 3,
    borderLeftColor: Colors.error,
    marginBottom: Spacing.sm,
  },
  crashAlertIcon: {
    width: 36,
    height: 36,
    borderRadius: Radii.sm,
    backgroundColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.sm,
  },
  crashAlertBody: {flex: 1},
  crashAlertTitle: {fontSize: 13, fontWeight: '700', color: Colors.error},
  crashAlertSub: {fontSize: 12, color: '#991B1B', marginTop: 1, lineHeight: 17},

  readinessRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  readinessBody: {flex: 1},
  readinessLabel: {...Typography.body, fontWeight: '600'},
  readinessHint: {...Typography.smallLabel, color: '#92400E', marginTop: 4, lineHeight: 17},
  readinessHintMuted: {...Typography.smallLabel, color: Colors.textTertiary, marginTop: 4},
  readinessIconOk: {fontSize: 16, fontWeight: '800', color: Colors.primary, width: 22, textAlign: 'center'},
  readinessIconBad: {fontSize: 16, fontWeight: '800', color: Colors.error, width: 22, textAlign: 'center'},
  readinessIconUnknown: {fontSize: 16, fontWeight: '800', color: Colors.textTertiary, width: 22, textAlign: 'center'},
  readinessIssuePill: {borderRadius: Radii.pill, paddingHorizontal: Spacing.sm, paddingVertical: 2},
  readinessIssuePillText: {fontSize: 10, fontWeight: '700', color: Colors.warning},
  readinessPendingPill: {borderRadius: Radii.pill, paddingHorizontal: Spacing.sm, paddingVertical: 2, backgroundColor: Colors.borderLight},
  readinessPendingPillText: {fontSize: 10, fontWeight: '700', color: Colors.textTertiary},
  readinessScore: {...Typography.smallLabel, color: Colors.textTertiary, marginTop: Spacing.md},

  // Alert card — 16px internal padding
  alertCard: {flexDirection: 'row', alignItems: 'center', gap: Layout.componentInternal, padding: Layout.componentInternal},
  alertIconWrap: {backgroundColor: `${Colors.primaryContainer}1A`, padding: Spacing.md, borderRadius: Radii.pill},
  alertIcon: {fontSize: 20},
  alertBody: {flex: 1},
  alertTitle: {...Typography.cardTitle, fontSize: 16},
  alertMessage: {...Typography.body},
  alertChevron: {fontSize: 22, color: Colors.outline},

  // Live monitoring — 16px grid gap
  liveTilesRow: {flexDirection: 'row', gap: Spacing.md},
  liveTile: {
    flex: 1,
    minHeight: 112,
    borderRadius: Radii.xl,
    padding: Spacing.md,
    justifyContent: 'flex-end',
    overflow: 'hidden',
    ...Elevation.card,
  },
  liveTileScreen: {backgroundColor: '#EDE9FE'},
  liveTileCamera: {backgroundColor: Colors.primaryContainer},
  liveTileAudio: {backgroundColor: '#2563EB'},
  liveTileDisabled: {opacity: 0.72},
  liveTileBadge: {
    position: 'absolute',
    top: Spacing.sm,
    right: Spacing.sm,
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
  },
  liveTileBadgeText: {...Typography.smallLabel, color: '#fff', fontSize: 10, fontWeight: '800'},
  liveTileIcon: {fontSize: 22, marginBottom: Spacing.half},
  liveTileLabel: {...Typography.cardTitle, fontSize: 15, color: Colors.textPrimary},
  liveTileSub: {...Typography.smallLabel, color: Colors.textSecondary, marginTop: 2},
  liveTileLabelMuted: {color: Colors.textTertiary},
  liveTileLabelOnDark: {...Typography.cardTitle, fontSize: 15, color: '#fff'},
  liveTileSubOnDark: {...Typography.smallLabel, color: 'rgba(255,255,255,0.8)', marginTop: 2},
  quickActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.outline,
    ...Elevation.card,
  },
  quickActionIcon: {fontSize: 28},
  quickActionTextCol: {flex: 1},
  quickActionLabel: {...Typography.cardTitle, fontSize: 16},
  quickActionSub: {...Typography.smallLabel, color: Colors.textSecondary, marginTop: 2, lineHeight: 18},
  ringProgressWrap: {marginTop: 12},
  ringProgressTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: Colors.border,
    overflow: 'hidden',
  },
  ringProgressFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: Colors.primaryContainer,
  },
  ringStatusNote: {
    ...Typography.smallLabel,
    color: Colors.textSecondary,
    marginTop: 8,
  },
  liveViewHint: {
    ...Typography.smallLabel,
    color: Colors.textSecondary,
    marginTop: Spacing.md,
    lineHeight: 18,
  },
  liveScreenCard: {
    height: 192,
    borderRadius: Radii.xl,
    overflow: 'hidden',
    marginBottom: Layout.componentInternal,
    ...Elevation.card,
  },
  liveScreenCardMuted: {
    borderWidth: 1,
    borderColor: Colors.border,
  },
  liveScreenGradient: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Colors.primaryContainer,
  },
  liveScreenGradientMuted: {
    backgroundColor: '#475569',
  },
  liveScreenContent: {
    flex: 1,
    padding: Layout.gutter,
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.08)',
  },
  liveScreenTop: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start'},
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.half,
  },
  setupPill: {
    backgroundColor: 'rgba(251, 191, 36, 0.25)',
  },
  livePillDot: {width: Spacing.sm, height: Spacing.sm, borderRadius: Radii.xs, backgroundColor: Colors.error},
  livePillText: {...Typography.smallLabel, color: '#fff'},
  liveScreenIcon: {fontSize: 28},
  liveScreenEyebrow: {...Typography.smallLabel, color: 'rgba(255,255,255,0.7)'},
  liveScreenTitle: {...Typography.cardTitle, color: '#fff'},
  liveScreenSub: {...Typography.caption, color: 'rgba(255,255,255,0.75)', marginTop: 4},
  liveScreenBlocked: {...Typography.caption, color: '#FDE68A', marginTop: 6, lineHeight: 18},
  monitorRow: {flexDirection: 'row', gap: Layout.componentInternal},
  monitorTile: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Layout.gutter,
    gap: Spacing.md,
    ...Elevation.card,
  },
  monitorTileTop: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  monitorTileIcon: {fontSize: 24, color: Colors.primaryContainer},
  statusChipReady: {backgroundColor: `${Colors.primaryContainer}1A`, borderRadius: Radii.pill, paddingHorizontal: Spacing.sm, paddingVertical: 2},
  statusChipListen: {backgroundColor: `${Colors.tertiary}1A`, borderRadius: Radii.pill, paddingHorizontal: Spacing.sm, paddingVertical: 2},
  statusChipText: {fontSize: 10, fontWeight: '700', color: Colors.primary},
  monitorTileLabel: {...Typography.cardTitle, fontSize: 16},
  monitorTileSub: {...Typography.smallLabel, color: Colors.textTertiary},

  // Activity
  activityHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Layout.gutter},
  activityLink: {...Typography.smallLabel, color: Colors.primaryContainer},
  activityBody: {flexDirection: 'row', alignItems: 'flex-end', gap: Layout.gutter},
  activityLabel: {...Typography.smallLabel, color: Colors.textSecondary, marginBottom: Spacing.half},
  activityTotal: {...Typography.number},
  barChart: {flex: 1, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 96, paddingBottom: Spacing.sm},
  barTrack: {width: 12, height: '100%', backgroundColor: Colors.surfaceContainer, borderRadius: Radii.xs, justifyContent: 'flex-end', overflow: 'hidden'},
  barFill: {width: '100%', borderRadius: Radii.xs, minHeight: 4},

  // Block all — 16px internal
  blockCard: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md, padding: Layout.componentInternal},
  blockLeft: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, flex: 1, minWidth: 0},
  blockTextCol: {flex: 1, minWidth: 0, gap: 2},
  blockTitle: {...Typography.cardTitle, fontSize: 16},
  blockHint: {...Typography.smallLabel, color: Colors.textSecondary},
  iconCircle: {width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center'},
  iconCircleText: {fontSize: 18, fontWeight: '700'},

  // Control grid — 16px gap, 24px tile padding
  controlGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: Layout.componentInternal},
  gridTileWrap: {width: (SW - Layout.screenPadding * 2 - Layout.componentInternal) / 2},
  gridTile: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Layout.gutter,
    ...Elevation.card,
  },
  gridTileLabel: {...Typography.cardTitle, fontSize: 16, marginTop: Layout.componentInternal},
  gridTileSub: {...Typography.smallLabel, color: Colors.textTertiary, marginTop: Spacing.half},
  gridTileFoot: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Layout.componentInternal},
  gridTileStatus: {...Typography.smallLabel, color: Colors.primaryContainer},
  gridTileArrow: {fontSize: 14, color: Colors.primaryContainer},

  // Location
  locationCard: {padding: Layout.gutter, overflow: 'hidden'},
  mapWrap: {borderRadius: Radii.lg, overflow: 'hidden'},
  mapOpenBtn: {
    marginTop: Spacing.sm,
    backgroundColor: Colors.primaryContainer,
    borderRadius: Radii.md,
    minHeight: Layout.touchTargetMin,
    paddingVertical: Spacing.md,
    paddingHorizontal: Layout.gutter,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapOpenBtnText: {...Typography.cardTitle, color: '#fff', fontSize: 14},
  noLocWrap: {
    minHeight: 168,
    backgroundColor: Colors.surfaceContainer,
    borderRadius: Radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Layout.gutter,
    paddingVertical: Layout.componentInternal,
  },
  noLocIcon: {fontSize: 28, marginBottom: Spacing.sm},
  noLocTitle: {...Typography.cardTitle, fontSize: 16, marginBottom: Spacing.half, textAlign: 'center'},
  noLocSub: {
    ...Typography.smallLabel,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: Layout.componentInternal,
    lineHeight: 18,
  },
  noLocBtn: {
    backgroundColor: Colors.primaryContainer,
    borderRadius: Radii.md,
    minHeight: Layout.touchTargetMin,
    paddingVertical: Spacing.md,
    paddingHorizontal: Layout.gutter,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  noLocBtnText: {...Typography.cardTitle, color: '#fff', fontSize: 14},

  // Menu rows — 72px height, 24px horizontal inset
  menuCard: {paddingVertical: 0, paddingHorizontal: Layout.gutter},
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: Layout.listRowHeight,
    paddingVertical: Layout.componentInternal,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderLight,
  },
  menuRowLast: {borderBottomWidth: 0},
  menuRowIcon: {fontSize: 22, color: Colors.textSecondary, width: 32, marginRight: Layout.componentInternal},
  menuRowBody: {flex: 1},
  menuRowTitle: {...Typography.cardTitle, fontSize: 15},
  menuRowSub: {...Typography.smallLabel, color: Colors.textTertiary},
  menuRowChevron: {fontSize: 22, color: Colors.outline},

  // Device details
  detailRow: {flexDirection: 'row', alignItems: 'center', paddingVertical: Layout.componentInternal, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.borderLight},
  detailRowLast: {borderBottomWidth: 0},
  detailIcon: {fontSize: 18, width: 28, color: Colors.outline},
  detailLabel: {flex: 1, ...Typography.body, fontWeight: '500', color: Colors.textPrimary, marginLeft: Spacing.sm},
  detailValue: {...Typography.body, fontWeight: '600'},

  // Revoke — 48px touch target
  revokeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    borderWidth: 2,
    borderColor: `${Colors.error}33`,
    backgroundColor: `${Colors.error}0D`,
    borderRadius: Radii.xl,
    minHeight: Layout.touchTargetMin,
    paddingVertical: Layout.componentInternal,
  },
  revokeIcon: {fontSize: 18, color: Colors.error},
  revokeText: {...Typography.cardTitle, color: Colors.error},
  revokeHint: {...Typography.smallLabel, color: Colors.textTertiary, textAlign: 'center', marginTop: Layout.componentInternal, paddingHorizontal: Layout.gutter},

  // Revoked state
  revokedBanner: {backgroundColor: Colors.dangerLight, borderRadius: Radii.md, padding: Layout.componentInternal, borderWidth: 1, borderColor: '#FECACA'},
  revokedBannerTitle: {fontSize: 16, fontWeight: '700', color: '#B91C1C', marginBottom: Spacing.half},
  revokedBannerBody: {fontSize: 13, color: '#7F1D1D', lineHeight: 18},
  revokedCard: {marginTop: Layout.componentInternal},
  setupAgainBtn: {backgroundColor: Colors.primaryContainer, borderRadius: Radii.xl, padding: Layout.componentInternal, alignItems: 'center', minHeight: Layout.touchTargetMin, justifyContent: 'center', ...Elevation.card},
  setupAgainTitle: {fontSize: 16, fontWeight: '700', color: '#fff'},
  setupAgainSub: {fontSize: 12, color: 'rgba(255,255,255,0.85)', marginTop: Spacing.half},
  pairingLabel: {...Typography.smallLabel, color: Colors.textTertiary, marginBottom: Spacing.sm},
  pairingCode: {fontSize: 28, fontWeight: '800', letterSpacing: 4, color: Colors.primary, textAlign: 'center', marginBottom: Spacing.sm},
  pairingHint: {fontSize: 12, color: Colors.textSecondary, lineHeight: 17},

  // Modal — 24px padding, 24px radius
  modalBackdrop: {flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'center', padding: Layout.gutter},
  modalCard: {backgroundColor: Colors.surface, borderRadius: Radii.xl, padding: Layout.gutter},
  modalTitle: {...Typography.cardTitle, marginBottom: Spacing.sm},
  modalBody: {...Typography.body, marginBottom: Layout.componentInternal},
  modalPrimary: {backgroundColor: Colors.primaryContainer, borderRadius: Radii.md, minHeight: Layout.touchTargetMin, paddingVertical: Spacing.md, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.half},
  modalPrimaryText: {color: '#fff', fontWeight: '700', fontSize: 15},
  modalCancel: {textAlign: 'center', color: Colors.textTertiary, fontWeight: '600', marginTop: Spacing.md},
  modalLink: {textAlign: 'center', color: Colors.info, fontWeight: '600', marginTop: Spacing.md},
});

import React from 'react';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {useAuthStore} from '../store/authStore';
import {SplashScreen} from '../screens/SplashScreen';
import {LoginScreen} from '../screens/LoginScreen';
import {RegisterScreen} from '../screens/RegisterScreen';
import {ForgotPasswordScreen} from '../screens/ForgotPasswordScreen';
import {ResetPasswordScreen} from '../screens/ResetPasswordScreen';
import {VerifyEmailScreen} from '../screens/VerifyEmailScreen';
import {MainTabsScreen} from '../screens/MainTabsScreen';
import {DeviceListScreen} from '../screens/DeviceListScreen';
import {DeviceDetailScreen} from '../screens/DeviceDetailScreen';
import {LiveMonitoringScreen} from '../screens/LiveMonitoringScreen';
import {NotificationsScreen} from '../screens/NotificationsScreen';
import {LocationScreen} from '../screens/LocationScreen';
import {AlertsScreen} from '../screens/AlertsScreen';
import {SettingsScreen} from '../screens/SettingsScreen';
import {ParentPinScreen} from '../screens/ParentPinScreen';
import {CameraPasswordScreen} from '../screens/CameraPasswordScreen';
import {ChildLoginPasswordScreen} from '../screens/ChildLoginPasswordScreen';
import {FamilyHandleScreen} from '../screens/FamilyHandleScreen';
import {PoliciesScreen} from '../screens/PoliciesScreen';
import {ScreenTimeScreen} from '../screens/ScreenTimeScreen';
import {RequestsScreen} from '../screens/RequestsScreen';
import {GeofencesScreen} from '../screens/GeofencesScreen';
import {AuditLogScreen} from '../screens/AuditLogScreen';
import {SubscriptionScreen} from '../screens/SubscriptionScreen';
import {AppRulesScreen} from '../screens/AppRulesScreen';
import {AppTimeLimitsScreen} from '../screens/AppTimeLimitsScreen';
import {ChangePasswordScreen} from '../screens/ChangePasswordScreen';
import {DeleteAccountScreen} from '../screens/DeleteAccountScreen';
import {SupportScreen} from '../screens/SupportScreen';

export type RootStackParamList = {
  Splash: undefined;
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
  ResetPassword: {token?: string} | undefined;
  VerifyEmail: {token?: string} | undefined;
  MainTabs: undefined;
  DeviceList: undefined;
  DeviceDetail: {deviceId: string};
  LiveMonitoring: {deviceId: string; initialStream?: 'SCREEN' | 'CAMERA' | 'AUDIO'};
  Policies: {deviceId: string};
  ScreenTime: {deviceId: string};
  Requests: undefined;
  Geofences: {deviceId: string};
  Notifications: {deviceId: string};
  Location: {deviceId: string};
  Alerts: undefined;
  Settings: undefined;
  Support: undefined;
  ParentPin: undefined;
  CameraPassword: undefined;
  FamilyHandle: {afterSetup?: 'pairing'} | undefined;
  ChildLoginPassword: {afterSetup?: 'DeviceList'} | undefined;
  AuditLog: undefined;
  Subscription: undefined;
  AppRules: {deviceId: string};
  AppTimeLimits: {deviceId: string};
  ChangePassword: undefined;
  DeleteAccount: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const accessToken = useAuthStore(s => s.accessToken);

  return (
    <Stack.Navigator
      key={accessToken ? 'app' : 'auth'}
      screenOptions={{headerShown: false, contentStyle: {flex: 1, backgroundColor: '#f1f5f9'}}}>
      {!accessToken ? (
        <>
          <Stack.Screen name="Splash" component={SplashScreen} />
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen name="Register" component={RegisterScreen} />
          <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
          <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} />
          <Stack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
        </>
      ) : (
        <>
          <Stack.Screen name="MainTabs" component={MainTabsScreen} />
          <Stack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
          <Stack.Screen name="DeviceList" component={DeviceListScreen} />
          <Stack.Screen name="DeviceDetail" component={DeviceDetailScreen} />
          <Stack.Screen name="LiveMonitoring" component={LiveMonitoringScreen} />
          <Stack.Screen name="Policies" component={PoliciesScreen} />
          <Stack.Screen name="ScreenTime" component={ScreenTimeScreen} />
          <Stack.Screen name="Requests" component={RequestsScreen} />
          <Stack.Screen name="Geofences" component={GeofencesScreen} />
          <Stack.Screen name="Notifications" component={NotificationsScreen} />
          <Stack.Screen name="Location" component={LocationScreen} />
          <Stack.Screen name="Alerts" component={AlertsScreen} />
          <Stack.Screen name="Settings" component={SettingsScreen} />
          <Stack.Screen name="Support" component={SupportScreen} />
          <Stack.Screen name="ParentPin" component={ParentPinScreen} />
          <Stack.Screen name="CameraPassword" component={CameraPasswordScreen} />
          <Stack.Screen name="FamilyHandle" component={FamilyHandleScreen} />
          <Stack.Screen name="ChildLoginPassword" component={ChildLoginPasswordScreen} />
          <Stack.Screen name="Subscription" component={SubscriptionScreen} />
          <Stack.Screen name="AuditLog" component={AuditLogScreen} />
          <Stack.Screen name="AppRules" component={AppRulesScreen} />
          <Stack.Screen name="AppTimeLimits" component={AppTimeLimitsScreen} />
          <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} />
          <Stack.Screen name="DeleteAccount" component={DeleteAccountScreen} />
        </>
      )}
    </Stack.Navigator>
  );
}

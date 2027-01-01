import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import Splash from './components/Splash';
import WelcomeBack from './components/WelcomeBack';
import Login from './components/Login';
import Authorization from './views/Authorization';
import { Header } from './components/Header';
import { BottomNav, ViewType } from './components/BottomNav';
import Dashboard from './views/Dashboard';
import Facilities from './views/Facilities';
import Doors from './views/Doors';
import Actions from './views/Actions';
import Cameras from './views/Cameras';
import Externals from './views/Externals';
import Utilities from './views/Utilities';
import Chats from './views/Chats';
import Settings from './views/Settings';
import { startHomeSecurityHub, homeSecurityHubConnection, rebuildHubConnections, resetJoinedChats } from './utils/signalr';
import { LoaderCircle, Lock, Unlock, DoorOpen, DoorClosed, Play, Radio, BellRing, MessageSquare, Gauge, ShieldAlert, CheckCircle2, X, MapPinOff, RefreshCw, Laptop, Smartphone } from 'lucide-react';
import {
  AUTH_SESSION_EXPIRED_EVENT,
  clearLastTokenRefreshTime,
  isTokenRefreshDue,
  refreshAndStoreLoginToken,
  saveAppNamesList,
  getStoredAppNamesList,
  saveToken,
  getImageUrl,
  logoutUser,
  checkLocationAvailability,
  DeviceSessionDto,
  normalizeDeviceSessionDto,
  acceptDeviceSession,
  revokeDeviceSession,
  parseServerDate,
  saveUserDetails,
  getUserDetails,
  getAppNamesIdList,
} from './utils/api';
import { clearCurrentDeviceSessionIds } from './utils/deviceInfo';
import {
  isBiometricEnabled,
  getBiometricStoredToken,
  getBiometricUserProfile,
  saveBiometricStoredToken,
  saveBiometricSnapshot,
  clearBiometricData,
} from './utils/biometrics';
import { playNotificationSound, stopAllSounds } from './utils/audio';
import { triggerHaptic } from './utils/haptics';
import { AppNotification } from './utils/notifications';
import { clearAllStores, clearStore, STORES } from './utils/db';
import { clearFileCache, FilePriority } from './utils/fileLoader';
import { AuthImage } from './components/AuthMedia';

import Logs from './views/Logs';
import { useLogs } from './context/LogsContext';
import { useData } from './context/DataContext';
import { useKeyboard } from './context/KeyboardContext';
import { GboardKeyboard } from './components/GboardKeyboard';
import {
  isEmbeddedMobileApp,
  notifyHostExitApp,
  notifyHostReady,
  notifyHostThemeChange,
  notifyHostViewChange,
  subscribeHostMessages,
} from './utils/mobileBridge';

type AppState = 'splash' | 'welcome' | 'login' | 'auth' | 'app';

export default function App() {
  const { clearLogs, fetchLogs } = useLogs();
  const { refreshData } = useData();
  const { isOpen: isGboardOpen, keyboardHeight } = useKeyboard();
  const [appState, setAppState] = useState<AppState>('splash');
  const [skipAutoLoginBiometric, setSkipAutoLoginBiometric] = useState(false);
  const [isQuickLocked, setIsQuickLocked] = useState(false);
  const [isEmbedded] = useState<boolean>(() => isEmbeddedMobileApp());
  const quickLockReturnViewRef = useRef<ViewType | null>(null);
  const [transitionDir, setTransitionDir] = useState(1); // 1 for left (forward), -1 for right (backward)
  const [currentView, setCurrentView] = useState<ViewType>(() => {
    const saved = localStorage.getItem('current_view');
    return (saved as ViewType) || 'dashboard';
  });
  const [navHidden, setNavHidden] = useState(false);
  const [settingsFullscreen, setSettingsFullscreen] = useState(false);
  const [authVerified, setAuthVerified] = useState<boolean>(() => {
    const token = localStorage.getItem('auth_token');
    if (!token) return false;
    return localStorage.getItem('auth_verified') === 'true';
  });
  const [isPulling, setIsPulling] = useState(false);
  const scrollRef = useRef<HTMLElement>(null);
  const handleLogoutRef = useRef<(skipApiLogout?: boolean) => Promise<void> | void>(() => {});
  const isLoggingOutRef = useRef(false);
  const deviceSessionUpdatedHandledRef = useRef(false);
  const fallbackRefreshAttemptedRef = useRef(false);

  const [locationBlocked, setLocationBlocked] = useState<{
    blocked: boolean;
    message: string;
    checking: boolean;
  }>({
    blocked: false,
    message: '',
    checking: false,
  });

  const [verifyDevicePrompts, setVerifyDevicePrompts] = useState<DeviceSessionDto[]>([]);
  const [verifyActionBusyId, setVerifyActionBusyId] = useState<string | null>(null);
  const [verifyActionError, setVerifyActionError] = useState<string | null>(null);

  const [refreshKey, setRefreshKey] = useState(0);
  const [pullDistance, setPullDistance] = useState(0);
  const [callBannerContainer, setCallBannerContainer] = useState<HTMLDivElement | null>(null);
  const [exitToast, setExitToast] = useState<string | null>(null);
  const touchStartY = useRef(0);
  const pullDistanceRef = useRef(0);
  const isMousePullingRef = useRef(false);
  const viewHistoryRef = useRef<ViewType[]>([]);
  const backPressCountRef = useRef(0);
  const backPressTimerRef = useRef<number | null>(null);
  const allowNextPopExitRef = useRef(false);

  const currentViewRef = useRef(currentView);

  useEffect(() => {
    currentViewRef.current = currentView;
  }, [currentView]);

  // Floating curved overlay notification states
  const [activeNotification, setActiveNotification] = useState<{
    isOpen: boolean;
    id?: string;
    title: string;
    message: string;
    photoUrl?: string;
    type?: 'message' | 'door' | 'action' | 'external' | 'utility' | 'security' | 'info';
    status?: 'locked' | 'unlocked' | 'open' | 'closed' | 'triggered' | 'active' | 'inactive' | 'success' | 'warn';
    badge?: string;
    chatId?: string;
  }>({
    isOpen: false,
    title: '',
    message: '',
    photoUrl: '',
    type: 'message'
  });

  const notificationTimeoutRef = useRef<any>(null);

  const triggerNotification = useCallback((
    titleOrNotif: string | AppNotification,
    messageText?: string,
    senderPhoto?: string,
    chatId?: string,
    type?: 'message' | 'door' | 'action' | 'external' | 'utility' | 'security' | 'info',
    status?: 'locked' | 'unlocked' | 'open' | 'closed' | 'triggered' | 'active' | 'inactive' | 'success' | 'warn',
    badge?: string
  ) => {
    // Read notification settings
    const alertsEnabled = localStorage.getItem('alerts_enabled') !== 'false';
    if (!alertsEnabled) return;

    let notifObj: AppNotification;
    if (typeof titleOrNotif === 'object') {
      notifObj = titleOrNotif;
    } else {
      notifObj = {
        title: titleOrNotif,
        message: messageText || '',
        photoUrl: senderPhoto || '',
        chatId,
        type: type || 'message',
        status,
        badge
      };
    }

    // Only suppress chat message notifications if we are ON the chats view AND actively in that exact same chat
    if (notifObj.type === 'message' && currentViewRef.current === 'chats') {
      const activeChatId = (window as any).__activeChatId;
      if (activeChatId && notifObj.chatId && String(activeChatId) === String(notifObj.chatId)) {
        return; // We are actively viewing the open chat
      }
    }

    if (notificationTimeoutRef.current) {
      clearTimeout(notificationTimeoutRef.current);
    }

    // Trigger haptic and sound
    triggerHaptic('incoming');
    playNotificationSound('messageReceived');

    // Set floating in-app notification variables
    setActiveNotification({
      isOpen: true,
      id: notifObj.id || String(Date.now()),
      title: notifObj.title || 'System Notification',
      message: notifObj.message || '',
      photoUrl: notifObj.photoUrl || '',
      type: notifObj.type || 'message',
      status: notifObj.status,
      badge: notifObj.badge,
      chatId: notifObj.chatId
    });

    // Close in exactly 6.5 seconds
    const duration = notifObj.duration || 6500;
    notificationTimeoutRef.current = setTimeout(() => {
      setActiveNotification(prev => ({ ...prev, isOpen: false }));
    }, duration);

    // Minimize / background parsing hooks
    const isBackground = document.visibilityState === 'hidden';
    if (isBackground) {
      console.log("[BG_NOTIFICATION_PARSED]", JSON.stringify(notifObj));

      // Bridge for standard mobile wrappers or Cordova / native postMessage
      if (typeof (window as any).ReactNativeWebView !== 'undefined') {
        (window as any).ReactNativeWebView.postMessage(JSON.stringify({
          type: "notification",
          title: notifObj.title,
          body: notifObj.message,
          icon: notifObj.photoUrl
        }));
      }

      // Standalone browser Notification
      if ('Notification' in window) {
        if (Notification.permission === 'granted') {
          try {
            new Notification(notifObj.title, {
              body: notifObj.message,
              icon: notifObj.photoUrl
            });
          } catch (e) {
            console.warn("Notification display error", e);
          }
        }
      }
    }
  }, []);

  // Listen to global custom notification dispatch events
  useEffect(() => {
    const handleCustomNotif = (e: CustomEvent<AppNotification>) => {
      if (e.detail) {
        triggerNotification(e.detail);
      }
    };
    window.addEventListener('show_custom_notification' as any, handleCustomNotif as any);
    return () => {
      window.removeEventListener('show_custom_notification' as any, handleCustomNotif as any);
    };
  }, [triggerNotification]);

  // Navigate to Settings -> In-App Keyboard when tapping the keyboard's Settings gear button
  useEffect(() => {
    const handleOpenKeyboardSettings = () => {
      try {
        sessionStorage.setItem('open_settings_subpage', 'keyboard');
      } catch {}
      setCurrentView((prev) => {
        if (prev === 'settings') return prev;
        setPreviousView(prev);
        return 'settings';
      });
      setNavHidden(false);
    };
    window.addEventListener('open_keyboard_settings', handleOpenKeyboardSettings);
    return () => {
      window.removeEventListener('open_keyboard_settings', handleOpenKeyboardSettings);
    };
  }, []);

  // HTML5 Web notification permission request
  useEffect(() => {
    if ('Notification' in window && Notification.permission !== 'granted' && Notification.permission !== 'denied') {
      Notification.requestPermission().catch(() => {});
    }
  }, []);

  const runLocationCheck = useCallback(async () => {
    setLocationBlocked((prev) => ({ ...prev, checking: true }));
    const res = await checkLocationAvailability();
    if (!res.allowed) {
      setLocationBlocked({
        blocked: true,
        message: res.message || 'This App is not available in your location!',
        checking: false,
      });
      homeSecurityHubConnection.stop().catch(() => {});
    } else {
      setLocationBlocked({
        blocked: false,
        message: '',
        checking: false,
      });
    }
  }, []);

  // Check user's location whenever the page is loaded
  useEffect(() => {
    runLocationCheck();
  }, [runLocationCheck]);

  useEffect(() => {
    const redirectExpiredSessionToLogin = () => {
      setIsQuickLocked(false);
      quickLockReturnViewRef.current = null;
      fallbackRefreshAttemptedRef.current = false;
      setAuthVerified(false);
      localStorage.removeItem('auth_verified');
      localStorage.removeItem('auth_token');
      clearLastTokenRefreshTime();
      saveBiometricStoredToken('');
      setSkipAutoLoginBiometric(true);
      setAppState((prev) => (prev === 'login' ? prev : 'login'));
      setTransitionDir(-1);
    };

    // Attempt to refresh the token every 2 weeks (persisted across reloads)
    const checkScheduledTokenRefresh = async () => {
      if (!isTokenRefreshDue()) return;
      const token = localStorage.getItem('auth_token') || (isBiometricEnabled() ? getBiometricStoredToken() : null);
      if (token) {
        try {
          const result = await refreshAndStoreLoginToken(token);
          if (result.ok && result.token) {
            if (isBiometricEnabled()) {
              saveBiometricStoredToken(result.token);
            }
          } else if (result.expired || result.response === null) {
            redirectExpiredSessionToLogin();
          }
        } catch (e) {
          console.error("Failed to refresh token", e);
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkScheduledTokenRefresh();
      }
    };

    window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, redirectExpiredSessionToLogin);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    // Poll hourly so a long-lived session triggers refresh right after 2 weeks elapse
    const interval = setInterval(checkScheduledTokenRefresh, 60 * 60 * 1000);
    return () => {
      window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, redirectExpiredSessionToLogin);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearInterval(interval);
    };
  }, []);

  // Listen to SignalR messages
  useEffect(() => {
    const handleReceivedMessage = (...args: any[]) => {
      console.log("[HOME_SIGNALR_EVENT: MessageSent/ReceiveMessage]", ...args);
      if (args.length === 0) return;
      
      let rawMsg = args[0];
      if (typeof args[0] === 'string' && args.length > 1 && typeof args[1] === 'object') {
        rawMsg = args[1];
      }
      
      if (!rawMsg) return;

      // Unpack rawMsg if nested inside result
      let msg = rawMsg;
      if (rawMsg && typeof rawMsg === 'object') {
        if ('result' in rawMsg && rawMsg.result) {
          msg = rawMsg.result;
        } else if ('Result' in rawMsg && rawMsg.Result) {
          msg = rawMsg.Result;
        }
      }

      const msgSenderId = msg.senderPersonId || msg.SenderPersonId || msg.personId || msg.PersonId || msg.senderId || msg.SenderId || 0;
      
      let senderName = msg.senderName || msg.SenderName || msg.fullName || msg.FullName || '';
      let senderPhoto = msg.senderProfileImageUrl || msg.SenderProfileImageUrl || msg.profileImageUrl || msg.ProfileImageUrl || msg.imageUrl || msg.ImageUrl || '';

      // Fallback: If person name or image url are not supplied, look them up in the app list (app_names_list)
      if (!senderName || !senderPhoto) {
        try {
          const appNames = getStoredAppNamesList();
          if (appNames) {
            const list = appNames.personIdNames || appNames.PersonIdNames || [];
            if (Array.isArray(list)) {
              const matchedPerson = list.find((p: any) => (p.id || p.Id) === msgSenderId);
              if (matchedPerson) {
                if (!senderName) {
                  senderName = matchedPerson.name || matchedPerson.Name || '';
                }
                if (!senderPhoto) {
                  senderPhoto = matchedPerson.imageUrl || matchedPerson.ImageUrl || '';
                }
              }
            }
          }
        } catch (e) {
          console.error("Failed to parse app_names_list in SignalR notification engine:", e);
        }
      }

      // If still not specified, use a friendly user ID tag
      if (!senderName) {
        senderName = `User #${msgSenderId}`;
      }

      // Resolve the sender's photo pointer through GetFileData endpoint
      const finalPhoto = senderPhoto ? (getImageUrl(senderPhoto) || '') : '';

      const text = msg.content || msg.Content || msg.text || msg.Text || (msg.type === 'image' || msg.type === 'Image' ? '📷 Image' : msg.type === 'audio' || msg.type === 'Audio' ? '🎵 Voice Note' : 'New message received');

      let cachedUserId = 0;
      try {
        const stored = localStorage.getItem('user_details');
        if (stored) {
          const userObj = JSON.parse(stored);
          cachedUserId = Number(userObj.id ?? userObj.Id ?? userObj.personId ?? userObj.PersonId ?? 0);
        }
      } catch (err) {
        console.warn("Could not retrieve current user details inside notification listener", err);
      }

      const isMe = cachedUserId > 0 && Number(msgSenderId) === Number(cachedUserId);
      
      // Trigger notification if not sent by user
      if (!isMe) {
        const msgChatId = (msg.chatId || msg.ChatId)?.toString();
        
        triggerNotification({
          title: senderName,
          message: text,
          photoUrl: finalPhoto,
          chatId: msgChatId,
          type: 'message',
          badge: 'Chat'
        });

        // Presence: Set user to online
        if (msgSenderId) {
            homeSecurityHubConnection.invoke("UserOnline", Number(msgSenderId)).catch(console.error);
        }
      }
    };

    const handleGetAppNamesDetails = (data: any) => {
      console.log("[HOME_SIGNALR_EVENT: GetAppNamesDetails]", data);
      if (data) {
        saveAppNamesList(data);
        if (isBiometricEnabled()) {
          const bioToken = getBiometricStoredToken();
          if (bioToken) {
            saveBiometricSnapshot(bioToken, getUserDetails()).catch(() => {});
          }
        }
        // Dispatch event to notify other components via custom and standard storage event
        window.dispatchEvent(new Event('app_names_updated'));
        window.dispatchEvent(new Event('storage'));
      }
    };

    const handleHighLevelLogOut = (data?: any) => {
      console.log("[HOME_SIGNALR_EVENT: HighLevelLogOut]", data);
      handleLogoutRef.current(true);
    };

    const handleLogOut = (personId?: any) => {
      console.log("[HOME_SIGNALR_EVENT: LogOut]", personId);
      try {
        const stored = localStorage.getItem('user_details');
        if (stored) {
          const userObj = JSON.parse(stored);
          const myId = userObj?.id || userObj?.Id || userObj?.personId || userObj?.PersonId || userObj?.person_id;
          
          if (personId !== undefined && personId !== null && personId !== '' && myId) {
            if (String(myId) === String(personId)) {
              handleLogoutRef.current(true);
            }
          } else {
            handleLogoutRef.current(true);
          }
        } else {
          handleLogoutRef.current(true);
        }
      } catch (err) {
        console.error("Error handling LogOut SignalR event:", err);
        handleLogoutRef.current(true);
      }
    };

    const handleAppLogout = () => {
      handleLogoutRef.current(false);
    };
    window.addEventListener('app_logout', handleAppLogout);

    const getCurrentUserInfo = () => {
      try {
        const stored = localStorage.getItem('user_details');
        if (!stored) return { myId: 0, isOwner: false };
        const userObj = JSON.parse(stored);
        const myId = Number(userObj?.id ?? userObj?.Id ?? userObj?.personId ?? userObj?.PersonId ?? 0);
        const roleName = String(userObj?.RoleName || userObj?.roleName || userObj?.role || userObj?.Role || '').toLowerCase();
        return { myId, isOwner: roleName === 'owner' };
      } catch {
        return { myId: 0, isOwner: false };
      }
    };

    const extractDeviceSessionArgs = (args: any[]) => {
      if (!args || args.length === 0) {
        return { targetPersonId: null as any, dto: null as DeviceSessionDto | null };
      }
      let targetPersonId: any = null;
      if (args.length >= 2 && (typeof args[0] === 'string' || typeof args[0] === 'number')) {
        targetPersonId = args[0];
      }
      let dto: DeviceSessionDto | null = null;
      for (let i = args.length - 1; i >= 0; i--) {
        dto = normalizeDeviceSessionDto(args[i]);
        if (dto) break;
      }
      return { targetPersonId, dto };
    };

    const enqueueVerifyPrompt = (dto: DeviceSessionDto) => {
      if (dto.isTrusted || dto.isRevoked) return;
      triggerHaptic('incoming');
      playNotificationSound('messageReceived');
      setVerifyActionError(null);
      setVerifyDevicePrompts((prev) => {
        const exists = prev.some((item) => item.sessionId === dto.sessionId);
        if (exists) {
          return prev.map((item) => (item.sessionId === dto.sessionId ? dto : item));
        }
        return [...prev, dto];
      });
    };

    const handleOwnerDeviceSession = (eventType: 'Created' | 'Updated' | 'Accepted', ...args: any[]) => {
      console.log(`[HOME_SIGNALR_EVENT: DeviceSession${eventType}]`, ...args);
      const { isOwner } = getCurrentUserInfo();
      if (!isOwner) return;

      const { dto } = extractDeviceSessionArgs(args);
      if (!dto) return;

      try {
        const rawList = localStorage.getItem('owner_device_sessions');
        const list: (DeviceSessionDto & { eventType?: string; receivedAt?: string })[] = rawList ? JSON.parse(rawList) : [];
        const entry = {
          ...dto,
          eventType,
          receivedAt: new Date().toISOString(),
        };
        const filtered = list.filter((item) => item.sessionId !== dto.sessionId);
        const nextList = [entry, ...filtered].slice(0, 25);
        localStorage.setItem('owner_device_sessions', JSON.stringify(nextList));
        window.dispatchEvent(new Event('device_session_event'));
      } catch (err) {
        console.warn('Failed to store owner device session event:', err);
      }

      if (eventType === 'Created') {
        enqueueVerifyPrompt(dto);
      } else if (eventType === 'Accepted' || dto.isTrusted || dto.isRevoked) {
        setVerifyDevicePrompts((prev) => prev.filter((item) => item.sessionId !== dto.sessionId));
      }

      const deviceLabel = dto.deviceName || dto.deviceModel || 'Device';
      const metaLabel = [dto.browserName, dto.operatingSystem].filter(Boolean).join(' · ') || 'Session activity';

      triggerNotification({
        id: `device-session-${eventType}-${dto.sessionId}-${Date.now()}`,
        title: `Device Session ${eventType}`,
        message: `${deviceLabel} · ${metaLabel}`,
        type: 'security',
        status: eventType === 'Accepted' ? 'success' : 'warn',
        badge: 'Security',
      });
    };

    const onDeviceSessionCreated = (...args: any[]) => handleOwnerDeviceSession('Created', ...args);
    const onDeviceSessionUpdated = (...args: any[]) => {
      if (deviceSessionUpdatedHandledRef.current) return;
      deviceSessionUpdatedHandledRef.current = true;
      homeSecurityHubConnection.off("DeviceSessionUpdated", onDeviceSessionUpdated);
      homeSecurityHubConnection.off("deviceSessionUpdated", onDeviceSessionUpdated);
      handleOwnerDeviceSession('Updated', ...args);
    };
    const onDeviceSessionAccepted = (...args: any[]) => handleOwnerDeviceSession('Accepted', ...args);

    const handleVerifyDeviceSession = (...args: any[]) => {
      console.log('[HOME_SIGNALR_EVENT: VerifyDeviceSession]', ...args);
      const { targetPersonId, dto } = extractDeviceSessionArgs(args);
      if (!dto) return;

      // Only filter if explicit personId from user_details conflicts with target
      try {
        const stored = localStorage.getItem('user_details');
        if (stored) {
          const userObj = JSON.parse(stored);
          const explicitPersonId = userObj?.personId ?? userObj?.PersonId;
          if (explicitPersonId !== undefined && explicitPersonId !== null && Number(explicitPersonId) > 0) {
            if (targetPersonId !== null && targetPersonId !== undefined && targetPersonId !== '' && String(targetPersonId) !== String(explicitPersonId)) {
              return;
            }
            if (dto.personId > 0 && String(dto.personId) !== String(explicitPersonId)) {
              return;
            }
          }
        }
      } catch {
        // ignore storage parse error
      }

      enqueueVerifyPrompt(dto);
    };

    const handleRevokeDeviceSession = (...args: any[]) => {
      console.log('[HOME_SIGNALR_EVENT: RevokeDeviceSession]', ...args);
      if (!args || args.length === 0) {
        handleLogoutRef.current(true);
        return;
      }

      let rawPayload = args.length >= 2 && typeof args[1] === 'object' ? args[1] : args[0];
      if (rawPayload && typeof rawPayload === 'object') {
        if ('result' in rawPayload && rawPayload.result) rawPayload = rawPayload.result;
        else if ('Result' in rawPayload && rawPayload.Result) rawPayload = rawPayload.Result;
      }

      const { myId } = getCurrentUserInfo();
      const targetPersonId =
        rawPayload?.personId ??
        rawPayload?.PersonId ??
        (args.length >= 2 && (typeof args[0] === 'number' || typeof args[0] === 'string') ? args[0] : undefined);
      const targetSessionId = rawPayload?.sessionId ?? rawPayload?.SessionId;

      if (targetSessionId) {
        setVerifyDevicePrompts((prev) => prev.filter((item) => item.sessionId !== String(targetSessionId)));
      }

      if (myId > 0 && targetPersonId !== undefined && targetPersonId !== null && targetPersonId !== '') {
        if (String(targetPersonId) !== String(myId)) {
          return;
        }
      }

      handleLogoutRef.current(true);
    };

    homeSecurityHubConnection.on("MessageSent", handleReceivedMessage);
    homeSecurityHubConnection.on("ReceiveMessage", handleReceivedMessage);
    homeSecurityHubConnection.on("GetAppNamesDetails", handleGetAppNamesDetails);
    homeSecurityHubConnection.on("HighLevelLogOut", handleHighLevelLogOut);
    homeSecurityHubConnection.on("highLevelLogOut", handleHighLevelLogOut);
    homeSecurityHubConnection.on("LogOut", handleLogOut);
    homeSecurityHubConnection.on("logOut", handleLogOut);
    homeSecurityHubConnection.on("DeviceSessionCreated", onDeviceSessionCreated);
    homeSecurityHubConnection.on("deviceSessionCreated", onDeviceSessionCreated);
    if (!deviceSessionUpdatedHandledRef.current) {
      homeSecurityHubConnection.on("DeviceSessionUpdated", onDeviceSessionUpdated);
      homeSecurityHubConnection.on("deviceSessionUpdated", onDeviceSessionUpdated);
    }
    homeSecurityHubConnection.on("DeviceSessionAccepted", onDeviceSessionAccepted);
    homeSecurityHubConnection.on("deviceSessionAccepted", onDeviceSessionAccepted);
    homeSecurityHubConnection.on("VerifyDeviceSession", handleVerifyDeviceSession);
    homeSecurityHubConnection.on("verifyDeviceSession", handleVerifyDeviceSession);
    homeSecurityHubConnection.on("RevokeDeviceSession", handleRevokeDeviceSession);
    homeSecurityHubConnection.on("revokeDeviceSession", handleRevokeDeviceSession);
    
    return () => {
      window.removeEventListener('app_logout', handleAppLogout);
      homeSecurityHubConnection.off("MessageSent", handleReceivedMessage);
      homeSecurityHubConnection.off("ReceiveMessage", handleReceivedMessage);
      homeSecurityHubConnection.off("GetAppNamesDetails", handleGetAppNamesDetails);
      homeSecurityHubConnection.off("HighLevelLogOut", handleHighLevelLogOut);
      homeSecurityHubConnection.off("highLevelLogOut", handleHighLevelLogOut);
      homeSecurityHubConnection.off("LogOut", handleLogOut);
      homeSecurityHubConnection.off("logOut", handleLogOut);
      homeSecurityHubConnection.off("DeviceSessionCreated", onDeviceSessionCreated);
      homeSecurityHubConnection.off("deviceSessionCreated", onDeviceSessionCreated);
      homeSecurityHubConnection.off("DeviceSessionUpdated", onDeviceSessionUpdated);
      homeSecurityHubConnection.off("deviceSessionUpdated", onDeviceSessionUpdated);
      homeSecurityHubConnection.off("DeviceSessionAccepted", onDeviceSessionAccepted);
      homeSecurityHubConnection.off("deviceSessionAccepted", onDeviceSessionAccepted);
      homeSecurityHubConnection.off("VerifyDeviceSession", handleVerifyDeviceSession);
      homeSecurityHubConnection.off("verifyDeviceSession", handleVerifyDeviceSession);
      homeSecurityHubConnection.off("RevokeDeviceSession", handleRevokeDeviceSession);
      homeSecurityHubConnection.off("revokeDeviceSession", handleRevokeDeviceSession);
    };
  }, [triggerNotification]);

  useEffect(() => {
    const applyTheme = () => {
      const sync = localStorage.getItem('app_theme_sync') === 'true';
      let isDark = false;
      if (sync) {
        isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        localStorage.setItem('app_theme', isDark ? 'dark' : 'light');
      } else {
        const storedTheme = localStorage.getItem('app_theme');
        isDark = storedTheme === 'dark';
        if (!isDark && storedTheme !== 'light') {
          localStorage.setItem('app_theme', 'light');
        }
      }

      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
      const themeColorMeta = document.querySelector('meta[name="theme-color"]');
      if (themeColorMeta) {
        themeColorMeta.setAttribute('content', isDark ? '#09090b' : '#ffffff');
      }
      notifyHostThemeChange(isDark ? 'dark' : 'light');
    };

    applyTheme();

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      if (localStorage.getItem('app_theme_sync') === 'true') {
        applyTheme();
      }
    };
    
    const handleSyncChanged = () => {
      applyTheme();
    };

    mediaQuery.addEventListener('change', handleChange);
    window.addEventListener('theme_sync_changed', handleSyncChanged);

    return () => {
      mediaQuery.removeEventListener('change', handleChange);
      window.removeEventListener('theme_sync_changed', handleSyncChanged);
    };
  }, []);

  // Bridge events for native mobile WebView / iframe host apps
  const handleDeviceBackRef = useRef<() => boolean>(() => false);
  const mobileBridgeHandlersRef = useRef({
    currentView: 'dashboard' as ViewType,
    previousView: null as ViewType | null,
    appState: 'splash' as AppState,
    changeView: (_v: ViewType, _pushHistory?: boolean) => {},
    quickLock: () => {},
  });

  const resetExitBackCounter = useCallback(() => {
    backPressCountRef.current = 0;
    if (backPressTimerRef.current !== null) {
      window.clearTimeout(backPressTimerRef.current);
      backPressTimerRef.current = null;
    }
    setExitToast(null);
  }, []);

  const handleDeviceBack = useCallback((): boolean => {
    const { currentView: cv, appState: state, changeView } = mobileBridgeHandlersRef.current;

    if (state === 'app') {
      // 1. Pop actual navigation history if available
      if (viewHistoryRef.current.length > 0) {
        let prev = viewHistoryRef.current.pop()!;
        while (prev === cv && viewHistoryRef.current.length > 0) {
          prev = viewHistoryRef.current.pop()!;
        }
        if (prev && prev !== cv) {
          resetExitBackCounter();
          changeView(prev, false);
          return true;
        }
      }

      // 2. Fallback hierarchy when history stack is empty
      if (['doors', 'actions', 'cameras', 'externals', 'utilities'].includes(cv)) {
        resetExitBackCounter();
        changeView('facilities', false);
        return true;
      }
      if (cv !== 'dashboard') {
        resetExitBackCounter();
        changeView('dashboard', false);
        return true;
      }
    }

    // 3. Root page: require 3 consecutive back triggers to exit the app
    backPressCountRef.current += 1;
    const count = backPressCountRef.current;

    if (backPressTimerRef.current !== null) {
      window.clearTimeout(backPressTimerRef.current);
      backPressTimerRef.current = null;
    }

    if (count >= 3) {
      resetExitBackCounter();
      notifyHostExitApp();
      try {
        window.close();
      } catch {
        // Ignore if browser blocks window.close()
      }
      allowNextPopExitRef.current = true;
      try {
        window.history.back();
      } catch {
        allowNextPopExitRef.current = false;
      }
      return false;
    }

    triggerHaptic('light');
    const remaining = 3 - count;
    setExitToast(
      remaining === 1
        ? 'Press back once more to exit'
        : `Press back ${remaining} more times to exit`
    );

    backPressTimerRef.current = window.setTimeout(() => {
      backPressCountRef.current = 0;
      backPressTimerRef.current = null;
      setExitToast(null);
    }, 2500);

    return true;
  }, [resetExitBackCounter]);

  useEffect(() => {
    handleDeviceBackRef.current = handleDeviceBack;
  }, [handleDeviceBack]);

  useEffect(() => {
    return () => {
      if (backPressTimerRef.current !== null) {
        window.clearTimeout(backPressTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    // Seed a history guard entry so device/browser back buttons trigger popstate
    try {
      if (!window.history.state?.__appGuard) {
        window.history.pushState({ __appGuard: true }, '', window.location.href);
      }
    } catch {
      // Ignore history API restrictions
    }

    const onPopState = () => {
      if (allowNextPopExitRef.current) {
        allowNextPopExitRef.current = false;
        return;
      }
      const consumed = handleDeviceBackRef.current();
      if (consumed) {
        try {
          window.history.pushState({ __appGuard: true }, '', window.location.href);
        } catch {
          // Ignore history API restrictions
        }
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  useEffect(() => {
    mobileBridgeHandlersRef.current = {
      currentView,
      previousView,
      appState,
      changeView: changeViewWithTransition,
      quickLock: handleQuickLock,
    };
  });

  useEffect(() => {
    const initialTheme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    notifyHostReady({ view: mobileBridgeHandlersRef.current.currentView, theme: initialTheme });

    const unsubscribe = subscribeHostMessages({
      onNavigate: (view) => {
        mobileBridgeHandlersRef.current.changeView(view);
      },
      onSetTheme: (theme) => {
        if (theme === 'system') {
          localStorage.setItem('app_theme_sync', 'true');
        } else {
          localStorage.setItem('app_theme_sync', 'false');
          localStorage.setItem('app_theme', theme);
        }
        window.dispatchEvent(new Event('theme_sync_changed'));
        const resolved = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
        notifyHostThemeChange(resolved);
      },
      onLock: () => {
        if (mobileBridgeHandlersRef.current.appState === 'app') {
          mobileBridgeHandlersRef.current.quickLock();
        }
      },
      onBack: () => {
        handleDeviceBackRef.current();
      },
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    notifyHostViewChange(currentView);
  }, [currentView]);

  useEffect(() => {
    if (appState === 'app' && authVerified && !locationBlocked.blocked) {
      const initHubAndUserOnline = async () => {
        await startHomeSecurityHub();
        try {
          const stored = localStorage.getItem('user_details');
          if (stored) {
            const userObj = JSON.parse(stored);
            const personId = userObj.id || userObj.Id || 0;
            // Introduce a short wait if state is still connecting
            if (String(homeSecurityHubConnection.state) === 'Connecting') {
              await new Promise(resolve => setTimeout(resolve, 1000));
            }
            if (personId && String(homeSecurityHubConnection.state) === 'Connected') {
              await homeSecurityHubConnection.invoke("UserOnline", Number(personId));
              console.log("[SignalR] Successfully invoked UserOnline for ID:", personId);
            }
          }
        } catch (e) {
          console.warn("[SignalR] Failed to invoke UserOnline on startup:", e);
        }
      };
      
      initHubAndUserOnline();
      
      const handleReconnected = async () => {
        try {
          const stored = localStorage.getItem('user_details');
          if (stored) {
            const userObj = JSON.parse(stored);
            const personId = userObj.id || userObj.Id || 0;
            if (personId && String(homeSecurityHubConnection.state) === 'Connected') {
              await homeSecurityHubConnection.invoke("UserOnline", Number(personId));
              console.log("[SignalR] Reconnected and invoked UserOnline");
            }
          }
        } catch (err) {
          console.warn("Failed to re-invoke UserOnline on reconnection:", err);
        }
      };

      try {
        homeSecurityHubConnection.onreconnected(handleReconnected);
      } catch (err) {
        console.warn("reconnection tracking registered as expected");
      }
    } else {
      homeSecurityHubConnection.stop();
    }
  }, [appState, authVerified, locationBlocked.blocked]);

  useEffect(() => {
    localStorage.setItem('app_state', appState);
  }, [appState]);

  useEffect(() => {
    localStorage.setItem('auth_verified', authVerified ? 'true' : 'false');
  }, [authVerified]);

  useEffect(() => {
    localStorage.setItem('current_view', currentView);
  }, [currentView]);

  const PULL_REFRESH_VIEWS: ViewType[] = ['dashboard', 'facilities', 'cameras', 'doors', 'actions', 'externals', 'utilities', 'logs'];

  const clearCachesForView = async (view: ViewType) => {
    if (view === 'doors') {
      delete (window as any).__cachedDoors;
      await refreshData().catch(err => console.warn("Failed to refresh doors data:", err));
    } else if (view === 'actions') {
      delete (window as any).__cachedActions;
      await refreshData().catch(err => console.warn("Failed to refresh actions data:", err));
    } else if (view === 'cameras') {
      delete (window as any).__cachedCameras;
      await clearStore(STORES.CAMERAS).catch(err => console.warn("Failed to clear cameras store on refresh:", err));
      await refreshData().catch(err => console.warn("Failed to refresh cameras data:", err));
    } else if (view === 'facilities' || view === 'externals' || view === 'utilities' || view === 'dashboard') {
      await refreshData().catch(err => console.warn("Failed to refresh data:", err));
    } else if (view === 'chats') {
      delete (window as any).__cachedChats;
      await clearStore(STORES.CHATS).catch(err => console.warn("Failed to clear chats store on refresh:", err));
    } else if (view === 'logs') {
      clearLogs();
      await fetchLogs(true).catch(err => console.warn("Failed to refresh logs:", err));
    }
  };

  const canStartPullAtTarget = (target: EventTarget | null) => {
    if (!PULL_REFRESH_VIEWS.includes(currentView) || isPulling || navHidden) return false;
    const targetEl = target as HTMLElement | null;
    if (targetEl && ['INPUT', 'TEXTAREA', 'SELECT', 'OPTION'].includes(targetEl.tagName)) {
      return false;
    }
    if (scrollRef.current && scrollRef.current.scrollTop > 1) {
      return false;
    }
    let node: HTMLElement | null = targetEl;
    while (node && node !== scrollRef.current) {
      if (node.scrollHeight > node.clientHeight + 2 && node.scrollTop > 1) {
        const style = window.getComputedStyle(node);
        if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
          return false;
        }
      }
      node = node.parentElement;
    }
    return true;
  };

  const executePullRefresh = async () => {
    setIsPulling(true);
    try {
      await clearCachesForView(currentView);
    } finally {
      setRefreshKey(prev => prev + 1);
      setTimeout(() => {
        setIsPulling(false);
      }, 450);
    }
  };

  const handleScroll = (e: React.UIEvent<HTMLElement>) => {
    const el = e.currentTarget;
    if (el.scrollTop < -40 && !isPulling && !navHidden && PULL_REFRESH_VIEWS.includes(currentView)) {
      executePullRefresh();
    }
  };

  const [previousView, setPreviousView] = useState<ViewType | null>(null);

  const changeViewWithTransition = (newView: ViewType, pushHistory: boolean = true) => {
    if (newView === currentView) return;
    if (pushHistory) {
      const history = viewHistoryRef.current;
      if (history[history.length - 1] !== currentView) {
        history.push(currentView);
        if (history.length > 30) {
          history.shift();
        }
      }
      resetExitBackCounter();
    }
    const viewsOrder: ViewType[] = ['dashboard', 'facilities', 'cameras', 'doors', 'actions', 'externals', 'utilities', 'chats', 'logs', 'settings'];
    const currentIndex = viewsOrder.indexOf(currentView);
    const newIndex = viewsOrder.indexOf(newView);
    const dir = pushHistory ? (newIndex > currentIndex ? 1 : -1) : -1;
    setTransitionDir(dir);
    setPreviousView(currentView);
    setCurrentView(newView);
    localStorage.setItem('current_view', newView);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!e.touches || e.touches.length === 0) return;
    const touch = e.touches[0];
    const target = e.target;

    touchStartY.current = touch.clientY;
    if (!canStartPullAtTarget(target)) {
      touchStartY.current = 0;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!e.touches || e.touches.length === 0) return;
    const touch = e.touches[0];
    const deltaY = touch.clientY - (touchStartY.current || touch.clientY);

    // Pull-to-refresh logic
    if (touchStartY.current > 0 && !isPulling && !navHidden) {
      if (deltaY > 10) {
        const damped = Math.min(90, (deltaY - 10) * 0.6);
        pullDistanceRef.current = damped;
        setPullDistance(damped);
      } else if (deltaY < -6) {
        pullDistanceRef.current = 0;
        setPullDistance(0);
      }
    }
  };

  const handleTouchEnd = () => {
    if (pullDistanceRef.current >= 50 && !isPulling && !navHidden) {
      executePullRefresh();
    }
    pullDistanceRef.current = 0;
    setPullDistance(0);
    touchStartY.current = 0;
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const target = e.target;
    isMousePullingRef.current = true;
    touchStartY.current = e.clientY;
    if (!canStartPullAtTarget(target)) {
      touchStartY.current = 0;
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isMousePullingRef.current) return;
    const deltaY = e.clientY - (touchStartY.current || e.clientY);

    if (isPulling || navHidden || touchStartY.current === 0) return;
    if (deltaY > 12) {
      const damped = Math.min(90, (deltaY - 12) * 0.6);
      pullDistanceRef.current = damped;
      setPullDistance(damped);
    }
  };

  const handleMouseUp = () => {
    if (!isMousePullingRef.current) return;
    isMousePullingRef.current = false;

    if (pullDistanceRef.current >= 50 && !isPulling && !navHidden) {
      executePullRefresh();
    }
    pullDistanceRef.current = 0;
    setPullDistance(0);
    touchStartY.current = 0;
  };

  const setAppStateWithTransition = (newState: AppState, direction: number) => {
    setTransitionDir(direction);
    setAppState(newState);
  };

  const fetchAllPostLoginData = useCallback(async (isRetryAfterRefresh = false) => {
    const token = localStorage.getItem('auth_token');
    if (!token) return;

    console.log("[AutoFetch] Automatically fetching doors, cameras, actions, chats, and logs after login...");

    let dataResult: Awaited<ReturnType<typeof refreshData>> = undefined;
    // Fetch doors, cameras, actions
    try {
      dataResult = await refreshData();
    } catch (err) {
      console.warn("[AutoFetch] Failed to fetch doors/cameras/actions:", err);
    }

    // If navigating to the dashboard did not return the necessary data to populate the app,
    // run RefreshLoginToken once and retry with the new JWT.
    if (
      !isRetryAfterRefresh &&
      !fallbackRefreshAttemptedRef.current &&
      dataResult &&
      (dataResult.unauthorized || dataResult.needsTokenRefresh || !dataResult.hasRequiredData)
    ) {
      fallbackRefreshAttemptedRef.current = true;
      const refreshResult = await refreshAndStoreLoginToken(token);
      if (refreshResult.ok && refreshResult.token) {
        if (isBiometricEnabled()) {
          saveBiometricStoredToken(refreshResult.token);
        }
        try {
          const appNamesData = await getAppNamesIdList();
          if (appNamesData) {
            saveAppNamesList(appNamesData);
          }
        } catch (e) {
          console.warn('[AutoFetch] Failed to refresh app names after token refresh:', e);
        }
        rebuildHubConnections().catch(err => console.warn('[AutoFetch] Failed to rebuild hubs after token refresh:', err));
        await fetchAllPostLoginData(true);
        return;
      }
      if (!refreshResult.ok && (refreshResult.expired || refreshResult.response === null)) {
        return; // AUTH_SESSION_EXPIRED_EVENT already redirected to login
      }
    } else if (dataResult?.hasRequiredData) {
      fallbackRefreshAttemptedRef.current = false;
    }

    // Fetch logs
    try {
      await fetchLogs(true);
    } catch (err) {
      console.warn("[AutoFetch] Failed to fetch logs:", err);
    }

    // Fetch chats
    try {
      if (typeof (window as any).__fetchChatsRef === 'function') {
        await (window as any).__fetchChatsRef();
      }
    } catch (err) {
      console.warn("[AutoFetch] Failed to fetch chats:", err);
    }
  }, [refreshData, fetchLogs]);

  useEffect(() => {
    if (appState === 'app' && !locationBlocked.blocked) {
      fetchAllPostLoginData();
    }
  }, [appState, authVerified, locationBlocked.blocked, fetchAllPostLoginData]);

  const handleQuickLock = () => {
    const activeToken = localStorage.getItem('auth_token');
    if (!activeToken) {
      setIsQuickLocked(false);
      quickLockReturnViewRef.current = null;
      setAppStateWithTransition('login', -1);
      return;
    }
    quickLockReturnViewRef.current = currentView;
    setIsQuickLocked(true);
    setAuthVerified(false);
    localStorage.removeItem('auth_verified');
    setNavHidden(false);
    stopAllSounds();
    setAppStateWithTransition('welcome', -1);
  };

  const handleBiometricWelcomeVerified = async () => {
    const wasQuickLocked = isQuickLocked;
    const returnView = wasQuickLocked ? quickLockReturnViewRef.current : null;
    const storedBioToken = getBiometricStoredToken();
    const activeToken = storedBioToken || localStorage.getItem('auth_token');
    if (!activeToken) {
      setIsQuickLocked(false);
      quickLockReturnViewRef.current = null;
      setAppStateWithTransition('login', -1);
      return;
    }

    let latestToken = activeToken;

    // Refresh the stored JWT only when the 2-week schedule is due;
    // otherwise enter the dashboard with the saved JWT and let fetchAllPostLoginData
    // trigger a fallback refresh if required dashboard data is missing or rejected.
    if (isTokenRefreshDue()) {
      const refreshResult = await refreshAndStoreLoginToken(activeToken);
      if (!refreshResult.ok && (refreshResult.expired || refreshResult.response === null)) {
        setIsQuickLocked(false);
        quickLockReturnViewRef.current = null;
        fallbackRefreshAttemptedRef.current = false;
        setAuthVerified(false);
        localStorage.removeItem('auth_verified');
        localStorage.removeItem('auth_token');
        clearLastTokenRefreshTime();
        saveBiometricStoredToken('');
        setSkipAutoLoginBiometric(true);
        setAppStateWithTransition('login', -1);
        return;
      }

      if (refreshResult.ok && refreshResult.token) {
        latestToken = refreshResult.token;
      } else {
        // Transient network error — keep using the stored JWT so offline/flaky tunnels don't lock the user out.
        saveToken(activeToken);
        console.warn('Failed to refresh login token for returning user:', refreshResult.message);
      }
    } else {
      saveToken(activeToken);
    }

    fallbackRefreshAttemptedRef.current = false;

    const shouldSyncBio = !wasQuickLocked || isBiometricEnabled();
    if (shouldSyncBio && latestToken) {
      saveBiometricStoredToken(latestToken);
    }

    const bioProfile = getBiometricUserProfile();
    if (!getUserDetails() && bioProfile?.userDetails) {
      saveUserDetails(bioProfile.userDetails);
    }

    setIsQuickLocked(false);
    quickLockReturnViewRef.current = null;

    localStorage.setItem('auth_verified', 'true');
    setAuthVerified(true);
    setCurrentView(returnView || 'dashboard');
    setAppStateWithTransition('app', 1);

    try {
      const appNamesData = await getAppNamesIdList();
      if (appNamesData) {
        saveAppNamesList(appNamesData);
      }
    } catch (e) {
      console.warn('Failed to fetch app names list after fingerprint unlock:', e);
    }

    if (shouldSyncBio && latestToken) {
      saveBiometricSnapshot(latestToken, getUserDetails()).catch(() => {});
    }

    rebuildHubConnections().catch(err => console.warn("Failed to rebuild hubs on biometric unlock:", err));
    setTimeout(() => {
      fetchAllPostLoginData();
    }, 100);
  };

  const handleLoginSuccess = () => {
    setAppStateWithTransition('auth', 1);
  };

  const handleAuthSuccess = () => {
    localStorage.setItem('auth_verified', 'true');
    setAuthVerified(true);
    const activeToken = localStorage.getItem('auth_token');
    if (activeToken && isBiometricEnabled()) {
      saveBiometricSnapshot(activeToken, getUserDetails()).catch(() => {});
    }
    rebuildHubConnections().catch(err => console.warn("Failed to rebuild hubs on auth success:", err));
    setAppStateWithTransition('app', 1);
    setTimeout(() => {
      fetchAllPostLoginData();
    }, 100);
  };

  const handleAuthFailMax = () => {
    setAuthVerified(false);
    setVerifyDevicePrompts([]);
    clearLogs();
    stopAllSounds();
    delete (window as any).__callLogsFetchedOnce;
    resetJoinedChats();
    clearCurrentDeviceSessionIds();
    localStorage.removeItem('owner_device_sessions');
    clearAllStores().catch(err => console.warn("Failed to clear DB on auth fail:", err));
    localStorage.removeItem('auth_verified');
    localStorage.removeItem('app_state');
    localStorage.removeItem('auth_token');
    clearLastTokenRefreshTime();
    localStorage.removeItem('user_details');
    fallbackRefreshAttemptedRef.current = false;
    setIsQuickLocked(false);
    quickLockReturnViewRef.current = null;
    clearBiometricData();
    localStorage.removeItem('app_names_list');
    setAppStateWithTransition('login', -1);
  };

  const handleLogout = async (skipApiLogout: boolean = false) => {
    if (isLoggingOutRef.current) return;
    isLoggingOutRef.current = true;
    try {
      if (!skipApiLogout && localStorage.getItem('auth_token')) {
        try {
          await logoutUser();
        } catch (err) {
          console.warn('POST /User/Logout failed:', err);
        }
      }

      setAuthVerified(false);
      setVerifyDevicePrompts([]);
      deviceSessionUpdatedHandledRef.current = false;
      fallbackRefreshAttemptedRef.current = false;
      clearLogs();
      stopAllSounds();
      clearFileCache();
      delete (window as any).__callLogsFetchedOnce;
      resetJoinedChats();
      homeSecurityHubConnection.stop().catch(() => {});
      clearAllStores().catch(err => console.warn("Failed to clear DB on logout:", err));
      clearCurrentDeviceSessionIds();
      localStorage.removeItem('owner_device_sessions');
      localStorage.removeItem('auth_verified');
      localStorage.removeItem('app_state');
      localStorage.removeItem('auth_token');
      clearLastTokenRefreshTime();
      localStorage.removeItem('user_details');
      localStorage.removeItem('app_names_list');
      setIsQuickLocked(false);
      quickLockReturnViewRef.current = null;
      clearBiometricData();
      localStorage.removeItem('activeChatId');
      localStorage.removeItem('current_view');
      sessionStorage.clear();
      setAppStateWithTransition('login', -1);
    } finally {
      isLoggingOutRef.current = false;
    }
  };

  const handleVerifyPromptAction = async (sessionId: string, action: 'accept' | 'revoke') => {
    setVerifyActionBusyId(sessionId);
    setVerifyActionError(null);
    triggerHaptic('medium');
    try {
      if (action === 'accept') {
        await acceptDeviceSession(sessionId);
        triggerHaptic('success');
      } else {
        await revokeDeviceSession(sessionId);
        triggerHaptic('warning');
      }
      setVerifyDevicePrompts((prev) => prev.filter((item) => item.sessionId !== sessionId));
    } catch (err: any) {
      triggerHaptic('warning');
      setVerifyActionError(
        err?.response?.data?.message ||
          err?.response?.data?.Message ||
          `Failed to ${action === 'accept' ? 'accept' : 'revoke'} device session.`
      );
    } finally {
      setVerifyActionBusyId(null);
    }
  };

  const handleDismissVerifyPrompt = (sessionId: string) => {
    setVerifyActionError(null);
    setVerifyDevicePrompts((prev) => prev.filter((item) => item.sessionId !== sessionId));
  };

  useEffect(() => {
    handleLogoutRef.current = handleLogout;
  });

  const getAnimationVariants = () => ({
    initial: (dir: number) => ({
      x: dir === 1 ? '100%' : '-100%',
      opacity: 0,
      position: 'absolute' as const,
      width: '100%',
      height: '100%'
    }),
    animate: {
      x: 0,
      opacity: 1,
      position: 'relative' as const,
      width: '100%',
      height: '100%'
    },
    exit: (dir: number) => ({
      x: dir === 1 ? '-100%' : '100%',
      opacity: 0,
      position: 'absolute' as const,
      width: '100%',
      height: '100%'
    })
  });

  return (
    <div className={isEmbedded
      ? "h-[100dvh] w-full bg-white dark:bg-zinc-950 flex flex-col font-sans tracking-normal overflow-hidden select-none"
      : "min-h-screen bg-zinc-950 flex items-center justify-center font-sans tracking-normal overflow-hidden select-none"
    }>
      <div
        className={isEmbedded
          ? "w-full h-[100dvh] bg-white dark:bg-zinc-900 overflow-hidden relative flex flex-col transition-[padding-bottom] duration-200"
          : "w-full max-w-[430px] h-[100dvh] sm:h-[880px] sm:max-h-[94vh] bg-white dark:bg-zinc-900 sm:rounded-[3rem] sm:shadow-[0_25px_60px_-15px_rgba(0,0,0,0.6)] overflow-hidden relative sm:border-[8px] sm:border-zinc-800 flex flex-col transition-[padding-bottom] duration-200"
        }
        style={{ paddingBottom: isGboardOpen && keyboardHeight > 0 ? `${keyboardHeight}px` : undefined }}
      >
        
        {appState === 'splash' && (
          <Splash onComplete={() => {
            if (isBiometricEnabled()) {
              setAppStateWithTransition('welcome', 1);
              return;
            }
            setAuthVerified(false);
            localStorage.removeItem('auth_verified');
            setAppStateWithTransition('login', 1);
          }} />
        )}

        <AnimatePresence initial={false} custom={transitionDir}>
          {appState === 'welcome' && (
            <motion.div
              key="welcome"
              custom={transitionDir}
              variants={getAnimationVariants()}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="bg-white dark:bg-zinc-950"
            >
              <WelcomeBack
                isQuickLock={isQuickLocked}
                onVerified={handleBiometricWelcomeVerified}
                onUsePassword={() => {
                  setIsQuickLocked(false);
                  quickLockReturnViewRef.current = null;
                  setSkipAutoLoginBiometric(true);
                  setAppStateWithTransition('login', -1);
                }}
              />
            </motion.div>
          )}

          {appState === 'login' && (
            <motion.div
              key="login"
              custom={transitionDir}
              variants={getAnimationVariants()}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="bg-white"
            >
              <Login
                onLogin={handleLoginSuccess}
                onBiometricLogin={handleBiometricWelcomeVerified}
                skipAutoBiometric={skipAutoLoginBiometric}
              />
            </motion.div>
          )}

          {appState === 'auth' && (
            <motion.div
              key="auth"
              custom={transitionDir}
              variants={getAnimationVariants()}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="bg-white"
            >
              <Authorization onSuccess={handleAuthSuccess} onFailMax={handleAuthFailMax} />
            </motion.div>
          )}

          {appState === 'app' && (
            <motion.div
              key="app"
              custom={transitionDir}
              variants={getAnimationVariants()}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="flex flex-col h-full bg-white relative w-full overflow-hidden"
            >
              <Header setView={changeViewWithTransition} onQuickLock={handleQuickLock} />

              {/* Active Call Banner Slot between App Header and contents below */}
              <div ref={setCallBannerContainer} className="shrink-0 w-full z-30" />
              
              {/* Snapchat-style Horizontal Bar Loading Indicator just below app header */}
              {isPulling && (
                <div className="h-1.5 w-full bg-zinc-200 dark:bg-zinc-850 relative overflow-hidden shrink-0 z-[120]">
                  <div 
                    className="h-full w-full absolute animate-snap-loading" 
                    style={{ background: 'linear-gradient(to right, #000000 0%, #000000 50%, #949499 50%, #949499 100%)' }}
                  />
                </div>
              )}
              
              <main 
                ref={scrollRef}
                onScroll={handleScroll}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                onTouchCancel={handleTouchEnd}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
                className={`flex-1 flex flex-col overflow-x-hidden relative w-full touch-pan-y ios-bounce overscroll-y-contain ${
                  ['chats', 'logs', 'settings', 'actions', 'externals', 'utilities'].includes(currentView) ? 'overflow-y-hidden' : 'overflow-y-auto'
                }`}
              >
                {/* Pull-down-to-refresh indicator shown when pulling down */}
                <div 
                  className="w-full shrink-0 flex justify-center items-center overflow-hidden transition-all duration-150" 
                  style={{ height: pullDistance > 0 ? Math.min(56, pullDistance * 0.7) : 0, opacity: pullDistance > 0 ? 1 : 0 }}
                >
                  <div className="flex gap-2 justify-center items-center bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 px-3.5 py-1.5 rounded-full shadow-sm">
                    {pullDistance >= 50 ? (
                      <>
                        <RefreshCw size={12} className="text-zinc-700 dark:text-zinc-200 animate-spin" />
                        <span className="text-[10px] font-bold tracking-wide text-zinc-700 dark:text-zinc-200">Release to refresh</span>
                      </>
                    ) : (
                      <>
                        <div className="w-2 h-2 bg-zinc-500 rounded-full animate-bounce [animation-duration:0.6s]"></div>
                        <div className="w-2 h-2 bg-zinc-600 rounded-full animate-bounce [animation-duration:0.6s] [animation-delay:0.15s]"></div>
                        <div className="w-2 h-2 bg-zinc-700 rounded-full animate-bounce [animation-duration:0.6s] [animation-delay:0.3s]"></div>
                      </>
                    )}
                  </div>
                </div>
                
                <div className={`w-full relative ${
                  ['chats', 'logs', 'settings', 'actions', 'externals', 'utilities'].includes(currentView)
                    ? 'flex-1 min-h-0 flex flex-col'
                    : 'flex-1 flex flex-col'
                }`}>
                  <AnimatePresence initial={false} custom={transitionDir} mode="wait">
                    <motion.div
                      key={currentView}
                      custom={transitionDir}
                      variants={{
                        initial: (dir: number) => ({
                          x: dir === 1 ? '100%' : '-100%',
                          opacity: 0,
                        }),
                        animate: {
                          x: 0,
                          opacity: 1,
                        },
                        exit: (dir: number) => ({
                          x: dir === 1 ? '-100%' : '100%',
                          opacity: 0,
                        })
                      }}
                      initial="initial"
                      animate="animate"
                      exit="exit"
                      transition={{ type: 'tween', duration: 0.25, ease: 'easeInOut' }}
                      className="w-full h-full flex flex-col flex-1 min-h-0"
                    >
                      {currentView === 'dashboard' && <Dashboard key={`dash-${refreshKey}`} onNavigate={changeViewWithTransition} />}
                      {currentView === 'facilities' && <Facilities key={`fac-${refreshKey}`} onNavigate={changeViewWithTransition} />}
                      {currentView === 'doors' && <Doors key={`door-${refreshKey}`} onBack={() => changeViewWithTransition('facilities')} />}
                      {currentView === 'actions' && <Actions key={`action-${refreshKey}`} onBack={() => changeViewWithTransition('facilities')} />}
                      {currentView === 'cameras' && <Cameras key={`cam-${refreshKey}`} onBack={() => changeViewWithTransition('facilities')} />}
                      {currentView === 'externals' && <Externals key={`ext-${refreshKey}`} onBack={() => changeViewWithTransition('facilities')} />}
                      {currentView === 'utilities' && <Utilities key={`util-${refreshKey}`} onBack={() => changeViewWithTransition('facilities')} />}
                      {currentView === 'chats' && <div key={`chat-${refreshKey}`} className="contents"></div>}
                      {currentView === 'logs' && <Logs key={`log-${refreshKey}`} />}
                      {currentView === 'settings' && (
                        <Settings
                          key={`set-${refreshKey}`}
                          onLogout={handleLogout}
                          onBack={previousView ? () => changeViewWithTransition(previousView) : undefined}
                          onFullScreenChange={setSettingsFullscreen}
                        />
                      )}
                    </motion.div>
                  </AnimatePresence>
                </div>

                <Chats 
                  onChatActive={(active) => setNavHidden(active)} 
                  onRefreshPage={() => setRefreshKey(prev => prev + 1)} 
                  isViewActive={currentView === 'chats'} 
                  onNavigateToChats={() => changeViewWithTransition('chats')}
                  callBannerContainer={callBannerContainer}
                />
              </main>
              
              {!navHidden && !(currentView === 'settings' && settingsFullscreen) && (['dashboard', 'facilities', 'chats', 'logs', 'settings'] as ViewType[]).includes(currentView) && (
                <BottomNav currentView={currentView} setView={changeViewWithTransition} />
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Curved Floating Overlay Notification */}
        <AnimatePresence>
          {activeNotification.isOpen && (
            <motion.div
              key={`floating-overlay-${activeNotification.id || 'notif'}`}
              variants={{
                hidden: { opacity: 0, y: -24, scale: 0.9, x: '-50%' },
                visible: { 
                  opacity: 1, 
                  y: 0, 
                  scale: 1, 
                  x: '-50%',
                  transition: { type: 'spring', damping: 22, stiffness: 350, mass: 0.8 } 
                },
                exit: { 
                  opacity: 0, 
                  y: -18, 
                  scale: 0.9, 
                  x: '-50%',
                  transition: { duration: 0.22, ease: 'easeInOut' } 
                }
              }}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={() => {
                const notifType = activeNotification.type;
                const chatId = activeNotification.chatId;

                if (notifType === 'message' || chatId) {
                  changeViewWithTransition('chats');
                } else if (notifType === 'door') {
                  changeViewWithTransition('doors');
                } else if (notifType === 'action') {
                  changeViewWithTransition('actions');
                } else if (notifType === 'external') {
                  changeViewWithTransition('externals');
                } else if (notifType === 'utility') {
                  changeViewWithTransition('utilities');
                }
                setActiveNotification(prev => ({ ...prev, isOpen: false }));
              }}
              className="absolute top-16 left-1/2 w-[92%] max-w-[390px] bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xl border border-zinc-300/80 dark:border-zinc-700/80 shadow-[0_12px_36px_rgba(0,0,0,0.22)] z-[400] rounded-full overflow-hidden cursor-pointer select-none active:scale-[0.98] transition-transform"
            >
              <div className="flex items-center gap-3.5 px-3.5 py-2.5 bg-transparent w-full">
                <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 border border-black/10 dark:border-white/10 relative flex items-center justify-center bg-zinc-100 dark:bg-zinc-800">
                  {activeNotification.photoUrl ? (
                    <AuthImage 
                      src={activeNotification.photoUrl} 
                      priority={FilePriority.NORMAL}
                      alt="" 
                      className="w-full h-full object-cover rounded-full pointer-events-none"
                    />
                  ) : activeNotification.type === 'door' ? (
                    <div className={`w-full h-full ${
                      activeNotification.status === 'locked' 
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400' 
                        : activeNotification.status === 'unlocked' 
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' 
                        : activeNotification.status === 'open' 
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' 
                        : 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-400'
                    } flex items-center justify-center rounded-full`}>
                      {activeNotification.status === 'locked' ? (
                        <Lock size={18} />
                      ) : activeNotification.status === 'unlocked' ? (
                        <Unlock size={18} />
                      ) : activeNotification.status === 'open' ? (
                        <DoorOpen size={18} />
                      ) : (
                        <DoorClosed size={18} />
                      )}
                    </div>
                  ) : activeNotification.type === 'action' ? (
                    <div className={`w-full h-full ${
                      activeNotification.status === 'triggered' || activeNotification.status === 'active'
                        ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400' 
                        : 'bg-zinc-500/15 text-zinc-500'
                    } flex items-center justify-center rounded-full`}>
                      <Play size={18} className={activeNotification.status === 'triggered' ? 'fill-indigo-600 dark:fill-indigo-400' : ''} />
                    </div>
                  ) : activeNotification.type === 'external' ? (
                    <div className={`w-full h-full ${
                      activeNotification.status === 'triggered'
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        : activeNotification.status === 'active'
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-zinc-500/15 text-zinc-500'
                    } flex items-center justify-center rounded-full`}>
                      {activeNotification.status === 'triggered' ? (
                        <BellRing size={18} className="animate-pulse text-rose-600 dark:text-rose-400" />
                      ) : (
                        <Radio size={18} />
                      )}
                    </div>
                  ) : activeNotification.type === 'utility' ? (
                    <div className={`w-full h-full ${
                      activeNotification.status === 'triggered'
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        : activeNotification.status === 'active'
                        ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                        : 'bg-zinc-500/15 text-zinc-500'
                    } flex items-center justify-center rounded-full`}>
                      {activeNotification.status === 'triggered' ? (
                        <BellRing size={18} className="animate-pulse text-rose-600 dark:text-rose-400" />
                      ) : (
                        <Gauge size={18} />
                      )}
                    </div>
                  ) : activeNotification.type === 'security' ? (
                    <div className={`w-full h-full ${
                      activeNotification.status === 'success'
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    } flex items-center justify-center rounded-full`}>
                      {activeNotification.status === 'success' ? (
                        <CheckCircle2 size={18} />
                      ) : (
                        <ShieldAlert size={18} />
                      )}
                    </div>
                  ) : (
                    <div className="w-full h-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-black text-xs uppercase rounded-full">
                      {activeNotification.title ? activeNotification.title.charAt(0) : <MessageSquare size={18} />}
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0 pr-2 py-0.5">
                  <div className="flex items-center gap-1.5">
                    <p className="font-black text-xs leading-tight text-zinc-900 dark:text-white truncate">
                      {activeNotification.title}
                    </p>
                    {activeNotification.badge && (
                      <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 shrink-0">
                        {activeNotification.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] leading-snug text-zinc-700 dark:text-zinc-300 font-medium truncate mt-0.5 max-w-full">
                    {activeNotification.message}
                  </p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* High-Priority Centered Device Verification Modal (DeviceSessionCreated / VerifyDeviceSession) */}
        <AnimatePresence>
          {verifyDevicePrompts.length > 0 && (() => {
            const session = verifyDevicePrompts[0];
            const isBusy = verifyActionBusyId === session.sessionId;
            const isMobile = String(session.deviceType || '').toLowerCase() === 'mobile';
            const timeText = session.createdAt || session.lastSeen
              ? parseServerDate(session.createdAt || session.lastSeen).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '';

            return (
              <motion.div
                key={`verify-modal-backdrop-${session.sessionId}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[999] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
              >
                <motion.div
                  key={`verify-modal-card-${session.sessionId}`}
                  initial={{ scale: 0.92, opacity: 0, y: 16 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  exit={{ scale: 0.92, opacity: 0, y: 16 }}
                  transition={{ type: 'spring', damping: 24, stiffness: 320 }}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="verify-device-modal-title"
                  className="bg-white dark:bg-zinc-900 border-2 border-amber-400/80 dark:border-amber-600/80 rounded-3xl p-6 w-full max-w-sm shadow-[0_24px_60px_rgba(0,0,0,0.45)] relative flex flex-col gap-4"
                >
                  <button
                    type="button"
                    onClick={() => handleDismissVerifyPrompt(session.sessionId)}
                    disabled={isBusy}
                    aria-label="Dismiss verification modal"
                    className="absolute top-4 right-4 p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
                  >
                    <X size={18} />
                  </button>

                  <div className="flex flex-col items-center text-center gap-2 pt-1">
                    <div className="w-14 h-14 rounded-2xl bg-amber-100 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center shadow-sm">
                      {isMobile ? <Smartphone size={28} /> : <Laptop size={28} />}
                    </div>
                    <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                      High Priority Security Check
                    </span>
                    <h2
                      id="verify-device-modal-title"
                      className="text-lg font-black text-zinc-900 dark:text-zinc-100 leading-tight"
                    >
                      Verify Incoming Device
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                      A new device session is requesting access. Confirm whether you trust this device.
                    </p>
                    {verifyDevicePrompts.length > 1 && (
                      <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                        1 of {verifyDevicePrompts.length} pending device verifications
                      </p>
                    )}
                  </div>

                  <div className="bg-zinc-50 dark:bg-zinc-800/75 border border-zinc-200 dark:border-zinc-700/70 rounded-2xl p-3.5 flex flex-col gap-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">Device</span>
                      <span className="font-bold text-zinc-900 dark:text-zinc-100 text-right truncate">
                        {session.deviceName || session.deviceModel || 'Unknown Device'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">Browser</span>
                      <span className="font-bold text-zinc-800 dark:text-zinc-200 text-right truncate">
                        {[session.browserName, session.browserVersion].filter(Boolean).join(' ') || 'Unknown Browser'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">System</span>
                      <span className="font-bold text-zinc-800 dark:text-zinc-200 text-right truncate">
                        {[session.operatingSystem, session.deviceType].filter(Boolean).join(' · ') || 'Unknown OS'}
                      </span>
                    </div>
                    {(session.ipAddress || session.countryCode || timeText) && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">Details</span>
                        <span className="font-medium text-zinc-600 dark:text-zinc-300 text-right truncate">
                          {[session.ipAddress, session.countryCode, timeText].filter(Boolean).join(' · ')}
                        </span>
                      </div>
                    )}
                  </div>

                  {verifyActionError && (
                    <p className="text-xs font-bold text-rose-600 dark:text-rose-400 text-center">
                      {verifyActionError}
                    </p>
                  )}

                  <div className="flex flex-col gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleVerifyPromptAction(session.sessionId, 'accept')}
                      className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer"
                    >
                      {isBusy ? <LoaderCircle size={15} className="animate-spin" /> : <CheckCircle2 size={16} />}
                      <span>Trust device</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleVerifyPromptAction(session.sessionId, 'revoke')}
                      className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer"
                    >
                      {isBusy ? <LoaderCircle size={15} className="animate-spin" /> : <ShieldAlert size={16} />}
                      <span>Revoke device</span>
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            );
          })()}
        </AnimatePresence>

        {/* Location Availability Blocker */}
        {locationBlocked.blocked && (
          <div className="absolute inset-0 z-[600] bg-zinc-50 dark:bg-zinc-950 flex flex-col items-center justify-center p-7 text-center">
            <div className="w-16 h-16 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-5 shadow-sm border border-rose-200 dark:border-rose-900/50">
              <MapPinOff size={32} />
            </div>
            <h2 className="text-xl font-black text-zinc-900 dark:text-zinc-100 mb-2">
              Location Restricted
            </h2>
            <p className="text-sm font-medium text-zinc-600 dark:text-zinc-400 max-w-xs leading-relaxed mb-6">
              {locationBlocked.message || 'This App is not available in your location!'}
            </p>
            <button
              type="button"
              onClick={runLocationCheck}
              disabled={locationBlocked.checking}
              className="px-5 py-3 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-bold text-xs flex items-center gap-2 hover:opacity-90 active:scale-[0.98] transition-all disabled:opacity-50 cursor-pointer"
            >
              {locationBlocked.checking ? (
                <LoaderCircle size={15} className="animate-spin" />
              ) : (
                <RefreshCw size={15} />
              )}
              <span>{locationBlocked.checking ? 'Checking Location...' : 'Try Again'}</span>
            </button>
          </div>
        )}

        <AnimatePresence>
          {exitToast && (
            <motion.div
              key="exit-toast"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              role="status"
              aria-live="polite"
              style={{
                bottom:
                  appState === 'app' && !navHidden
                    ? 'calc(5.75rem + var(--safe-area-bottom))'
                    : 'calc(1.5rem + var(--safe-area-bottom))',
              }}
              className="pointer-events-none absolute left-1/2 -translate-x-1/2 z-[950] px-4 py-2 rounded-full bg-zinc-900/92 dark:bg-zinc-100/95 text-white dark:text-zinc-900 text-[12.5px] font-semibold shadow-lg whitespace-nowrap"
            >
              {exitToast}
            </motion.div>
          )}
        </AnimatePresence>

        <GboardKeyboard />
      </div>
    </div>
  );
}

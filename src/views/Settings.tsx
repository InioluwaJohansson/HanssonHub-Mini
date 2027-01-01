import React, { useState, useEffect, useRef } from 'react';
import { Fingerprint, Shield, ShieldCheck, Settings as SettingsIcon, KeyRound, Lock, X, LoaderCircle, CheckCircle, Moon, Sun, Globe, Check, Bell, ChevronLeft, ChevronRight, Palette, Copy, Clock, Download, Smartphone, ShieldAlert, LogOut, Monitor, Laptop, Volume2, VolumeX, Vibrate, Keyboard, Plus, Trash2, ImagePlus, User } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  isBiometricAvailable,
  registerBiometric,
  saveBiometricStoredToken,
  getBiometricStoredToken,
  saveBiometricSnapshot,
  clearBiometricData,
  isBiometricEnabled,
  setBiometricDisabled,
} from '../utils/biometrics';
import {
  getToken,
  changePassword,
  changeAuthCode,
  getUserDetails,
  getBaseUrl,
  saveBaseUrl,
  api,
  DeviceSessionDto,
  acceptDeviceSession,
  revokeDeviceSession,
  parseServerDate,
} from '../utils/api';
import { rebuildHubConnections, homeSecurityHubConnection, startHomeSecurityHub } from '../utils/signalr';
import ConfirmAuthModal from '../components/ConfirmAuthModal';
import {
  triggerHaptic,
  isHapticSupported,
  HAPTIC_PATTERN_PRESETS,
  HapticPatternPreset,
  getHapticPatternPreset,
  setHapticPatternPreset,
  previewHapticPattern,
} from '../utils/haptics';
import {
  NOTIFICATION_SOUND_PRESETS,
  NotificationSoundPreset,
  getNotificationSoundPreset,
  setNotificationSoundPreset,
  previewNotificationSound,
} from '../utils/audio';
import { isStandaloneMode, canInstallPWA, promptPWAInstall, onInstallableChange } from '../utils/pwa';
import { useKeyboard } from '../context/KeyboardContext';
import { ChatThemeEditor } from '../components/ChatThemeEditor';
import { CHAT_THEME_PRESETS, getGlobalChatTheme } from '../utils/chatPreferences';
import { GboardKeyboard } from '../components/GboardKeyboard';
import { KeyboardPhotoCropModal } from '../components/KeyboardPhotoCropModal';
import { CircularColorPicker } from '../components/CircularColorPicker';
import {
  KEYBOARD_THEME_PRESETS,
  buildCustomColorKeyboardTheme,
  buildPhotoKeyboardTheme,
  getKeyboardThemeImage,
  saveKeyboardThemeImage,
} from '../utils/keyboardPreferences';
import { AuthImage } from '../components/AuthMedia';

function ModalInput({
  label,
  type = "text",
  value,
  onChange,
  placeholder,
  error,
  inputMode,
  pattern,
  maxLength
}: {
  label: string;
  type?: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder?: string;
  error?: boolean;
  inputMode?: "search" | "text" | "email" | "tel" | "url" | "numeric" | "decimal" | "none";
  pattern?: string;
  maxLength?: number;
}) {
  const [focused, setFocused] = useState(false);

  return (
    <div className="flex flex-col gap-1 w-full">
      <div className="relative w-full">
        <input
          type={type}
          value={value}
          onChange={onChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          inputMode={inputMode}
          pattern={pattern}
          maxLength={maxLength}
          autoComplete="off"
          className={`w-full bg-transparent text-slate-900 dark:text-zinc-100 py-2 px-1 text-sm rounded-none border-t-0 border-l-0 border-r-0 border-b-2 focus:outline-none focus:ring-0 transition-colors ${
            error
              ? 'border-red-500 dark:border-red-500'
              : value
              ? 'border-emerald-500 dark:border-emerald-500'
              : 'border-slate-300 dark:border-zinc-700'
          }`}
        />
        <div
          className={`absolute bottom-0 left-0 h-[2px] bg-gradient-to-r from-blue-500 via-indigo-500 to-emerald-500 dark:from-blue-400 dark:via-indigo-400 dark:to-emerald-400 transition-all duration-1000 ease-in-out ${
            focused ? 'w-full' : 'w-0'
          }`}
        />
      </div>
    </div>
  );
}

export default function Settings({ onBack, onLogout, onFullScreenChange }: { onBack?: () => void, onLogout?: (skipApiLogout?: boolean) => Promise<void> | void, onFullScreenChange?: (fullscreen: boolean) => void, key?: string | React.Key }) {
  const userDetails = getUserDetails();
  const isOwner = String(userDetails?.RoleName || userDetails?.roleName || userDetails?.role || userDetails?.Role || '').toLowerCase() === 'owner';

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [ownerSessions, setOwnerSessions] = useState<(DeviceSessionDto & { eventType?: string; receivedAt?: string })[]>(() => {
    try {
      const raw = localStorage.getItem('owner_device_sessions');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [sessionActionBusy, setSessionActionBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!isOwner) return;
    const syncOwnerSessions = () => {
      try {
        const raw = localStorage.getItem('owner_device_sessions');
        setOwnerSessions(raw ? JSON.parse(raw) : []);
      } catch {
        setOwnerSessions([]);
      }
    };
    window.addEventListener('device_session_event', syncOwnerSessions);
    return () => {
      window.removeEventListener('device_session_event', syncOwnerSessions);
    };
  }, [isOwner]);

  const handleOwnerSessionAction = async (sessionId: string, action: 'accept' | 'revoke') => {
    setSessionActionBusy(sessionId);
    triggerHaptic('medium');
    try {
      if (action === 'accept') {
        await acceptDeviceSession(sessionId);
      } else {
        await revokeDeviceSession(sessionId);
      }
      setOwnerSessions((prev) => {
        const updated = prev.map((s) =>
          s.sessionId === sessionId
            ? {
                ...s,
                isTrusted: action === 'accept' ? true : s.isTrusted,
                isRevoked: action === 'revoke' ? true : s.isRevoked,
                eventType: action === 'accept' ? 'Accepted' : 'Revoked',
              }
            : s
        );
        localStorage.setItem('owner_device_sessions', JSON.stringify(updated));
        return updated;
      });
    } catch (err) {
      console.error(`Failed to ${action} device session:`, err);
    } finally {
      setSessionActionBusy(null);
    }
  };

  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioEnabled, setBioEnabled] = useState(false);
  const [darkEnabled, setDarkEnabled] = useState(() => {
    return localStorage.getItem('app_theme') === 'dark';
  });
  const [syncWithOs, setSyncWithOs] = useState(() => {
    return localStorage.getItem('app_theme_sync') === 'true';
  });

  const [apiUrl, setApiUrl] = useState(() => getBaseUrl());
  const [isUrlSaved, setIsUrlSaved] = useState(false);
  const [tokenCopied, setTokenCopied] = useState(false);
  const [generatingToken, setGeneratingToken] = useState(false);
  const [generatedTokenString, setGeneratedTokenString] = useState<string | null>(null);
  const [tokenExpiryTime, setTokenExpiryTime] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState<string>('');

  useEffect(() => {
    if (!tokenExpiryTime) {
      setTimeLeft('');
      return;
    }
    const expiryDate = parseServerDate(tokenExpiryTime).getTime();
    
    const interval = setInterval(() => {
      const now = new Date().getTime();
      const distance = expiryDate - now;

      if (distance < 0) {
        clearInterval(interval);
        setTimeLeft('Expired');
        return;
      }

      const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((distance % (1000 * 60)) / 1000);
      setTimeLeft(`${minutes}m ${seconds}s`);
    }, 1000);

    return () => clearInterval(interval);
  }, [tokenExpiryTime]);

  const handleGenerateToken = async () => {
    setGeneratingToken(true);
    try {
      const response = await api.post('/User/GenerateToken', '', {
        headers: {
          'accept': '*/*'
        }
      });
      
      let tokenCode = typeof response.data === 'string' ? response.data : String(response.data);
      let expiry = '';
      
      if (response.data && typeof response.data === 'object') {
        const data = response.data.Data || response.data.data || response.data.Result || response.data.result || response.data;
        if (data.TokenCode || data.tokenCode) {
          tokenCode = data.TokenCode || data.tokenCode;
          expiry = data.ExpiryTime || data.expiryTime || '';
        }
      }
      
      setGeneratedTokenString(tokenCode);
      setTokenExpiryTime(expiry);
    } catch (e) {
      console.error(e);
    } finally {
      setGeneratingToken(false);
    }
  };

  const handleCopyToken = async () => {
    if (generatedTokenString) {
      await navigator.clipboard.writeText(generatedTokenString);
      setTokenCopied(true);
      setTimeout(() => setTokenCopied(false), 3000);
    }
  };

  const [settingsPage, setSettingsPage] = useState<'main' | 'appearance' | 'sounds' | 'account' | 'keyboard'>(() => {
    try {
      const target = sessionStorage.getItem('open_settings_subpage');
      if (target === 'keyboard') {
        sessionStorage.removeItem('open_settings_subpage');
        return 'keyboard';
      }
    } catch {}
    return 'main';
  });
  const [globalTheme, setGlobalTheme] = useState(() => getGlobalChatTheme());
  const [showKbColorPicker, setShowKbColorPicker] = useState(false);
  const [customKbColor, setCustomKbColor] = useState('#1E40AF');

  useEffect(() => {
    const syncTheme = () => setGlobalTheme(getGlobalChatTheme());
    const openKeyboardPage = () => {
      try {
        sessionStorage.removeItem('open_settings_subpage');
      } catch {}
      setSettingsPage('keyboard');
    };
    window.addEventListener('chat_theme_updated', syncTheme);
    window.addEventListener('storage', syncTheme);
    window.addEventListener('open_keyboard_settings', openKeyboardPage);
    return () => {
      window.removeEventListener('chat_theme_updated', syncTheme);
      window.removeEventListener('storage', syncTheme);
      window.removeEventListener('open_keyboard_settings', openKeyboardPage);
    };
  }, []);

  const activePresetLabel =
    globalTheme.presetId === 'custom'
      ? 'Custom'
      : CHAT_THEME_PRESETS.find((p) => p.id === globalTheme.presetId)?.name || 'Classic';

  // Notification states
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => localStorage.getItem('alerts_enabled') !== 'false');
  const [soundsEnabled, setSoundsEnabled] = useState(() => localStorage.getItem('sounds_enabled') !== 'false');
  const [soundPreset, setSoundPreset] = useState<NotificationSoundPreset>(() => getNotificationSoundPreset());
  const [hapticPreset, setHapticPreset] = useState<HapticPatternPreset>(() => getHapticPatternPreset());
  const hapticSupported = isHapticSupported();

  const handleSelectSoundPreset = (preset: NotificationSoundPreset) => {
    setSoundPreset(preset);
    setNotificationSoundPreset(preset);
    if (preset !== 'silent') {
      previewNotificationSound(preset);
    }
  };

  const handleSelectHapticPreset = (preset: HapticPatternPreset) => {
    setHapticPreset(preset);
    setHapticPatternPreset(preset);
    if (preset !== 'off') {
      previewHapticPattern(preset);
    }
  };

  useEffect(() => {
    const syncThemeState = () => {
      setDarkEnabled(localStorage.getItem('app_theme') === 'dark');
      setSyncWithOs(localStorage.getItem('app_theme_sync') === 'true');
    };
    window.addEventListener('theme_sync_changed', syncThemeState);
    window.addEventListener('storage', syncThemeState);
    return () => {
      window.removeEventListener('theme_sync_changed', syncThemeState);
      window.removeEventListener('storage', syncThemeState);
    };
  }, []);

  const handleToggleDarkTheme = () => {
    const nextDark = !darkEnabled;
    const nextTheme = nextDark ? 'dark' : 'light';
    setDarkEnabled(nextDark);
    localStorage.setItem('app_theme', nextTheme);
    // Disable OS sync whenever the user manually toggles the dark theme switch
    if (syncWithOs) {
      setSyncWithOs(false);
    }
    localStorage.setItem('app_theme_sync', 'false');

    document.documentElement.classList.toggle('dark', nextDark);
    document.documentElement.style.colorScheme = nextTheme;
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', nextDark ? '#09090b' : '#ffffff');
    }
    window.dispatchEvent(new Event('theme_sync_changed'));
  };

  const handleToggleSyncWithOs = () => {
    const nextSync = !syncWithOs;
    setSyncWithOs(nextSync);
    localStorage.setItem('app_theme_sync', String(nextSync));

    const nextDark = nextSync
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : darkEnabled;
    const nextTheme = nextDark ? 'dark' : 'light';
    setDarkEnabled(nextDark);
    localStorage.setItem('app_theme', nextTheme);
    document.documentElement.classList.toggle('dark', nextDark);
    document.documentElement.style.colorScheme = nextTheme;
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', nextDark ? '#09090b' : '#ffffff');
    }
    window.dispatchEvent(new Event('theme_sync_changed'));
  };

  const toggleNotifications = () => {
    const next = !notificationsEnabled;
    setNotificationsEnabled(next);
    localStorage.setItem('alerts_enabled', String(next));
  };

  const toggleSounds = () => {
    const next = !soundsEnabled;
    setSoundsEnabled(next);
    localStorage.setItem('sounds_enabled', String(next));
  };

  // Modals
  const [showPassModal, setShowPassModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showLogoutDevicesConfirm, setShowLogoutDevicesConfirm] = useState(false);
  const [showLogoutAllUsersConfirm, setShowLogoutAllUsersConfirm] = useState(false);
  const [pendingAction, setPendingAction] = useState<'password' | 'authCode' | 'logoutDevices' | 'logoutAllUsers' | null>(null);

  // Password Form
  const [pPassword, setPPassword] = useState('');
  const [pToken, setPToken] = useState('');
  const [pAuthCode, setPAuthCode] = useState('');
  const [pNewPass, setPNewPass] = useState('');
  const [pConfPass, setPConfPass] = useState('');
  
  // Auth Form
  const [aToken, setAToken] = useState('');
  const [aPass, setAPass] = useState('');
  const [aNewAuth, setANewAuth] = useState('');
  const [aConfAuth, setAConfAuth] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [isPwaInstalled, setIsPwaInstalled] = useState(() => isStandaloneMode());
  const [canInstall, setCanInstall] = useState(false);
  const [installStatus, setInstallStatus] = useState<string | null>(null);
  const {
    enabled: gboardEnabled,
    setEnabled: setGboardEnabled,
    showNumberRow,
    setShowNumberRow,
    showKeyBorders,
    setShowKeyBorders,
    clipboardEnabled,
    setClipboardEnabled,
    emojiEnabled,
    setEmojiEnabled,
    glideEnabled,
    setGlideEnabled,
    keyboardTheme,
    setKeyboardTheme,
    customKeyboardThemes,
    addCustomKeyboardTheme,
    removeCustomKeyboardTheme,
  } = useKeyboard();

  const [keyboardPreviewText, setKeyboardPreviewText] = useState('');
  const [pendingCropImageSrc, setPendingCropImageSrc] = useState<string | null>(null);
  const [customThemeBgUrls, setCustomThemeBgUrls] = useState<Record<string, string>>({});
  const kbPhotoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    const loadThumbnails = async () => {
      const next: Record<string, string> = {};
      for (const theme of customKeyboardThemes) {
        if (theme.kind === 'image' && theme.backgroundImageId) {
          const url = await getKeyboardThemeImage(theme.backgroundImageId);
          if (url) next[theme.id] = url;
        }
      }
      if (active) setCustomThemeBgUrls(next);
    };
    loadThumbnails();
    return () => {
      active = false;
    };
  }, [customKeyboardThemes]);

  const handleSelectKeyboardPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPendingCropImageSrc(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmCroppedKeyboardPhoto = async (
    croppedDataUrl: string,
    overlayDim: number,
    keyOpacity: number
  ) => {
    const imgId = await saveKeyboardThemeImage(croppedDataUrl);
    const theme = buildPhotoKeyboardTheme(
      imgId,
      overlayDim,
      keyOpacity,
      `Photo ${customKeyboardThemes.length + 1}`
    );
    addCustomKeyboardTheme(theme);
    setPendingCropImageSrc(null);
    triggerHaptic('success');
  };

  useEffect(() => {
    setIsPwaInstalled(isStandaloneMode());
    const unsubscribe = onInstallableChange((installable) => {
      setCanInstall(installable);
    });
    return () => unsubscribe();
  }, []);

  const handleInstallPWA = async () => {
    triggerHaptic('medium');
    const outcome = await promptPWAInstall();
    if (outcome === 'accepted') {
      setInstallStatus('Home Security installed successfully!');
      setIsPwaInstalled(true);
      setCanInstall(false);
      setTimeout(() => setInstallStatus(null), 3000);
    } else if (outcome === 'dismissed') {
      setInstallStatus('Installation dismissed');
      setTimeout(() => setInstallStatus(null), 3000);
    }
  };

  useEffect(() => {
    isBiometricAvailable().then(() => setBioAvailable(true));
    setBioEnabled(isBiometricEnabled());
  }, []);

  const handleToggleBio = async () => {
    triggerHaptic('heavy');
    if (bioEnabled) {
      clearBiometricData();
      setBiometricDisabled(true);
      setBioEnabled(false);
    } else {
      const currentUser = getUserDetails();
      const uname = currentUser?.userName || currentUser?.UserName || 'User';
      const registered = await registerBiometric(uname);
      if (registered) {
        setBiometricDisabled(false);
        const token = getToken();
        if (token) {
          await saveBiometricSnapshot(token, currentUser);
          setBioEnabled(true);
        }
      }
    }
  };

  const [pAttempted, setPAttempted] = useState(false);
  const [aAttempted, setAAttempted] = useState(false);

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPAttempted(true);
    setErrorMsg('');
    if (!pPassword || !pToken || !pAuthCode || !pNewPass || !pConfPass) {
      return;
    }
    if (pNewPass !== pConfPass) {
      setErrorMsg('Passwords do not match');
      return;
    }
    setPendingAction('password');
    setShowConfirmModal(true);
  };

  const handleAuthSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAAttempted(true);
    setErrorMsg('');
    if (!aToken || !aPass || !aNewAuth || !aConfAuth) {
        return;
    }
    if (aNewAuth !== aConfAuth) {
      setErrorMsg('Authorization codes do not match');
      return;
    }
    setPendingAction('authCode');
    setShowConfirmModal(true);
  };

  const executePendingAction = async (confirmedAuthCode: string) => {
    setShowConfirmModal(false);
    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');

    const userDetails = getUserDetails();
    const userId = userDetails?.id || userDetails?.Id || 0;

    try {
      if (pendingAction === 'password') {
        const res = await changePassword({
          password: pPassword,
          newPassword: pNewPass,
          tokenCode: pToken,
          authorizationCode: pAuthCode,
        });
        if (res && (res.status === true || res.Status === true)) {
          setSuccessMsg(res.message || res.Message || 'Password updated successfully');
          setPPassword('');
          setPToken('');
          setPAuthCode('');
          setPNewPass('');
          setPConfPass('');
          setPAttempted(false);
          setTimeout(() => setShowPassModal(false), 2000);
        } else {
          setErrorMsg(res?.message || res?.Message || 'Action failed. Please try again.');
        }
      } else if (pendingAction === 'authCode') {
        const res = await changeAuthCode({
          password: aPass,
          tokenCode: aToken,
          newAuthorizationCode: aNewAuth,
        });
        if (res && (res.status === true || res.Status === true)) {
          setSuccessMsg(res.message || res.Message || 'Authorization code updated successfully');
          setAPass('');
          setAToken('');
          setANewAuth('');
          setAConfAuth('');
          setAAttempted(false);
          setTimeout(() => setShowAuthModal(false), 2000);
        } else {
          setErrorMsg(res?.message || res?.Message || 'Action failed. Please try again.');
        }
      } else if (pendingAction === 'logoutDevices') {
        const token = getToken() || localStorage.getItem('auth_token') || '';
        const personId = Number(userId || userDetails?.personId || userDetails?.PersonId || 0);

        try {
          if (homeSecurityHubConnection && String(homeSecurityHubConnection.state) === 'Connected') {
            await homeSecurityHubConnection.invoke("LogOutPersonId", token, Number(personId));
          } else {
            await startHomeSecurityHub();
            if (String(homeSecurityHubConnection.state) === 'Connected') {
              await homeSecurityHubConnection.invoke("LogOutPersonId", token, Number(personId));
            }
          }
        } catch (hubErr) {
          console.warn("Could not invoke LogOutPersonId via SignalR:", hubErr);
        }

        if (onLogout) {
          await onLogout(false);
        } else {
          window.dispatchEvent(new Event('app_logout'));
        }
        return;
      } else if (pendingAction === 'logoutAllUsers') {
        const token = getToken() || localStorage.getItem('auth_token') || '';

        try {
          if (homeSecurityHubConnection && String(homeSecurityHubConnection.state) === 'Connected') {
            await homeSecurityHubConnection.invoke("LogOutAllUsers", token);
          } else {
            await startHomeSecurityHub();
            if (String(homeSecurityHubConnection.state) === 'Connected') {
              await homeSecurityHubConnection.invoke("LogOutAllUsers", token);
            }
          }
        } catch (hubErr) {
          console.warn("Could not invoke LogOutAllUsers via SignalR:", hubErr);
        }

        if (onLogout) {
          await onLogout(false);
        } else {
          window.dispatchEvent(new Event('app_logout'));
        }
        return;
      }
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Action failed. Please try again.');
    } finally {
      setLoading(false);
      setPendingAction(null);
    }
  };

  useEffect(() => {
    if (!onFullScreenChange) return;
    onFullScreenChange(settingsPage === 'appearance');
    return () => {
      onFullScreenChange(false);
    };
  }, [settingsPage, onFullScreenChange]);

  if (settingsPage === 'appearance') {
    return (
      <ChatThemeEditor
        mode="global"
        onBack={() => setSettingsPage('main')}
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-zinc-950 relative pb-[calc(6rem+var(--safe-area-bottom))] overflow-y-auto">
      {settingsPage === 'sounds' && (
        <div className="px-5 pt-2.5 pb-5 flex flex-col gap-3 shrink-0 z-10 bg-slate-50 dark:bg-zinc-950">
          <div className="flex items-center justify-between gap-2 mb-1">
            <div>
              <h3 className="text-2xl font-black text-slate-800 dark:text-zinc-100 flex items-center gap-2">
                <Volume2 size={24} className="text-emerald-600 dark:text-emerald-400" /> Sounds &amp; Haptics
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium tracking-wide">
                Customize notification tones and vibration feel
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setSettingsPage('main');
              }}
              className="p-2.5 rounded-full hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 transition-colors cursor-pointer shrink-0"
              aria-label="Back to Settings"
              title="Go Back"
            >
              <ChevronLeft size={24} />
            </button>
          </div>

          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-800 flex flex-col gap-4 transition-colors">
            <div className="flex flex-col gap-2.5">
              <span className="text-xs font-bold text-slate-700 dark:text-zinc-200 flex items-center gap-1.5">
                {soundPreset === 'silent' ? <VolumeX size={14} className="text-slate-400" /> : <Volume2 size={14} className="text-emerald-600 dark:text-emerald-400" />}
                Notification Sound
              </span>

              {!soundsEnabled && (
                <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  Sound Effects are currently muted in Settings. Enable them to hear alerts automatically.
                </p>
              )}

              <div className="grid grid-cols-2 gap-2">
                {NOTIFICATION_SOUND_PRESETS.map((option) => {
                  const active = soundPreset === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => handleSelectSoundPreset(option.id)}
                      className={`flex items-center justify-between gap-2 px-3 py-2.5 min-h-[48px] rounded-xl border text-left transition-all active:scale-[0.98] cursor-pointer ${
                        active
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-900 dark:text-emerald-200'
                          : 'bg-slate-50 dark:bg-zinc-800/60 border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:border-slate-300 dark:hover:border-zinc-600'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold leading-tight truncate">{option.label}</p>
                        <p className="text-[10px] text-slate-500 dark:text-zinc-400 leading-tight mt-0.5 truncate">{option.description}</p>
                      </div>
                      {active && <Check size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="h-px bg-slate-100 dark:bg-zinc-800 w-full" />

            <div className="flex flex-col gap-2.5">
              <span className="text-xs font-bold text-slate-700 dark:text-zinc-200 flex items-center gap-1.5">
                <Vibrate size={14} className={hapticPreset === 'off' ? 'text-slate-400' : 'text-indigo-600 dark:text-indigo-400'} />
                Vibration Pattern
              </span>

              <div className="grid grid-cols-2 gap-2">
                {HAPTIC_PATTERN_PRESETS.map((option) => {
                  const active = hapticPreset === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => handleSelectHapticPreset(option.id)}
                      className={`flex items-center justify-between gap-2 px-3 py-2.5 min-h-[48px] rounded-xl border text-left transition-all active:scale-[0.98] cursor-pointer ${
                        active
                          ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-500 text-indigo-900 dark:text-indigo-200'
                          : 'bg-slate-50 dark:bg-zinc-800/60 border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:border-slate-300 dark:hover:border-zinc-600'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold leading-tight truncate">{option.label}</p>
                        <p className="text-[10px] text-slate-500 dark:text-zinc-400 leading-tight mt-0.5 truncate">{option.description}</p>
                      </div>
                      {active && <Check size={14} className="text-indigo-600 dark:text-indigo-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              {!hapticSupported && (
                <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                  Saved for supported mobile devices that allow vibration feedback.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {settingsPage === 'account' && (
        <div className="px-5 pt-2.5 pb-5 flex flex-col gap-3 shrink-0 z-10 bg-slate-50 dark:bg-zinc-950">
          <div className="flex items-center justify-between gap-2 mb-1">
            <div>
              <h3 className="text-2xl font-black text-slate-800 dark:text-zinc-100 flex items-center gap-2">
                <KeyRound size={24} className="text-indigo-600 dark:text-indigo-400" /> Account
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium tracking-wide">
                Auth code, password &amp; session security
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setSettingsPage('main');
              }}
              className="p-2.5 rounded-full hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 transition-colors cursor-pointer shrink-0"
              aria-label="Back to Settings"
              title="Go Back"
            >
              <ChevronLeft size={24} />
            </button>
          </div>

          {/* User Profile Card with Trust Badge, Name & Username */}
          {(() => {
            const fullName =
              userDetails?.fullName ||
              userDetails?.FullName ||
              userDetails?.name ||
              userDetails?.Name ||
              [userDetails?.firstName || userDetails?.FirstName, userDetails?.lastName || userDetails?.LastName]
                .filter(Boolean)
                .join(' ')
                .trim() ||
              userDetails?.userName ||
              userDetails?.UserName ||
              userDetails?.username ||
              'Account User';
            const rawUsername =
              userDetails?.userName ||
              userDetails?.UserName ||
              userDetails?.username ||
              userDetails?.Username ||
              '';
            const displayUsername = rawUsername
              ? rawUsername.startsWith('@')
                ? rawUsername
                : `@${rawUsername}`
              : '';
            const profileImgUrl =
              userDetails?.imageUrl ||
              userDetails?.ImageUrl ||
              userDetails?.profileImageUrl ||
              userDetails?.ProfileImageUrl ||
              userDetails?.imgUrl ||
              userDetails?.ImgUrl ||
              '';
            const initials = fullName
              .split(/\s+/)
              .slice(0, 2)
              .map((w: string) => w.charAt(0).toUpperCase())
              .join('') || 'U';
            return (
              <div className="w-full bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-800 flex items-center gap-4">
                <div className="relative w-16 h-16 shrink-0">
                  <div className="w-16 h-16 rounded-full overflow-hidden bg-indigo-100 dark:bg-indigo-950/60 border-2 border-white dark:border-zinc-800 shadow-sm flex items-center justify-center">
                    {profileImgUrl ? (
                      <AuthImage
                        src={profileImgUrl}
                        alt={fullName}
                        className="w-full h-full object-cover"
                        fallback={
                          <span className="text-lg font-extrabold text-indigo-700 dark:text-indigo-300">
                            {initials}
                          </span>
                        }
                      />
                    ) : initials ? (
                      <span className="text-lg font-extrabold text-indigo-700 dark:text-indigo-300">
                        {initials}
                      </span>
                    ) : (
                      <User size={26} className="text-indigo-600 dark:text-indigo-300" />
                    )}
                  </div>
                  <span
                    className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center ring-2 ring-white dark:ring-zinc-900 shadow-sm"
                    title="Trusted account"
                    aria-label="Trusted account badge"
                  >
                    <ShieldCheck size={14} strokeWidth={2.5} />
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <p className="font-bold text-slate-900 dark:text-zinc-100 text-base leading-tight truncate">
                      {fullName}
                    </p>
                  </div>
                  {displayUsername && (
                    <p className="text-xs font-medium text-slate-500 dark:text-zinc-400 truncate mt-0.5">
                      {displayUsername}
                    </p>
                  )}
                  <div className="flex items-center gap-1 mt-1.5">
                    <ShieldCheck size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      Trusted Account
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Change Auth Code Card */}
          <button
            type="button"
            onClick={() => { setShowAuthModal(true); setErrorMsg(''); setSuccessMsg(''); }}
            className="w-full bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-800 flex items-center justify-between hover:border-blue-300 dark:hover:border-blue-500 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-full bg-indigo-100 dark:bg-indigo-950/60">
                <KeyRound size={24} className="text-indigo-600 dark:text-indigo-400" />
              </div>
              <div className="text-left">
                <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Change Auth Code</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">Update your 6-digit PIN code</p>
              </div>
            </div>
            <ChevronRight size={20} className="text-slate-400 dark:text-zinc-500" />
          </button>

          {/* Change Password Card */}
          <button
            type="button"
            onClick={() => { setShowPassModal(true); setErrorMsg(''); setSuccessMsg(''); }}
            className="w-full bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-800 flex items-center justify-between hover:border-blue-300 dark:hover:border-blue-500 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-full bg-rose-100 dark:bg-rose-950/60">
                <Lock size={24} className="text-rose-600 dark:text-rose-400" />
              </div>
              <div className="text-left">
                <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Change Password</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">Update your account password</p>
              </div>
            </div>
            <ChevronRight size={20} className="text-slate-400 dark:text-zinc-500" />
          </button>

          {/* Session Security & Logout Card */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-800 flex flex-col gap-4 transition-colors">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400">
                <LogOut size={24} />
              </div>
              <div>
                <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Session Security &amp; Sign Out</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">Manage active sessions across devices</p>
              </div>
            </div>

            <div className="flex flex-col gap-3 pt-1">
              <div className="flex flex-col gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-100 dark:border-zinc-700/50">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 shrink-0">
                    <LogOut size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 dark:text-zinc-100 text-xs">Logout</p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">Sign out from this device</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={() => {
                    triggerHaptic('medium');
                    setShowLogoutConfirm(true);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 active:scale-[0.99] text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {isLoggingOut ? <LoaderCircle size={13} className="animate-spin" /> : <LogOut size={13} />}
                  <span>{isLoggingOut ? 'Logging out...' : 'Logout'}</span>
                </button>
              </div>

              <div className="flex flex-col gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-100 dark:border-zinc-700/50">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-rose-100 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 shrink-0">
                    <Smartphone size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 dark:text-zinc-100 text-xs">Logout From All Devices</p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">Sign out of all active sessions for your account</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('heavy');
                    setShowLogoutDevicesConfirm(true);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 active:scale-[0.99] text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <LogOut size={13} />
                  <span>Log Out</span>
                </button>
              </div>

              {isOwner && (
                <div className="flex flex-col gap-3 p-3.5 rounded-xl bg-red-50/70 dark:bg-red-950/30 border border-red-200/70 dark:border-red-900/40">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400 shrink-0">
                      <ShieldAlert size={18} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="font-bold text-slate-900 dark:text-zinc-100 text-xs">Log Out All Users</p>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-red-100 dark:bg-red-900/60 text-red-700 dark:text-red-300">
                          Owner
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">Terminate all active user sessions across system</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('heavy');
                      setShowLogoutAllUsersConfirm(true);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 active:scale-[0.99] text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <ShieldAlert size={13} />
                    <span>Log Out All</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {settingsPage === 'keyboard' && (
        <div className="px-5 pt-2.5 pb-5 flex flex-col gap-3 shrink-0 z-10 bg-slate-50 dark:bg-zinc-950">
          <div className="flex items-center justify-between gap-2 mb-1">
            <div>
              <h3 className="text-2xl font-black text-slate-800 dark:text-zinc-100 flex items-center gap-2">
                <Keyboard size={24} className="text-blue-600 dark:text-blue-400" /> In-App Keyboard
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium tracking-wide">
                Glide typing, key borders, themes &amp; live preview
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setSettingsPage('main');
              }}
              className="p-2.5 rounded-full hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 transition-colors cursor-pointer shrink-0"
              aria-label="Back to Settings"
              title="Go Back"
            >
              <ChevronLeft size={24} />
            </button>
          </div>

          {/* Live Interactive Keyboard Preview */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-3.5 shadow-sm border border-slate-200 dark:border-zinc-800 flex flex-col gap-2.5 transition-colors">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                Keyboard Preview
              </span>
              {keyboardPreviewText && (
                <button
                  type="button"
                  onClick={() => setKeyboardPreviewText('')}
                  className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Clear text
                </button>
              )}
            </div>

            <div className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 min-h-[38px] text-xs text-slate-800 dark:text-zinc-100 break-words whitespace-pre-wrap flex items-center">
              {keyboardPreviewText ? (
                <span>{keyboardPreviewText}</span>
              ) : (
                <span className="text-slate-400 dark:text-zinc-500">
                  Tap keys or glide across letters to test live...
                </span>
              )}
            </div>

            <GboardKeyboard
              preview
              previewText={keyboardPreviewText}
              onPreviewTextChange={setKeyboardPreviewText}
            />
          </div>

          {/* Keyboard Features & Toggles */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-800 flex flex-col gap-4 transition-colors">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Enable In-App Keyboard</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Google-style keys with numbers, symbols &amp; long-press accents
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={gboardEnabled}
                onClick={() => {
                  triggerHaptic('medium');
                  setGboardEnabled(!gboardEnabled);
                }}
                aria-label="Enable in-app keyboard"
                className={`w-12 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${gboardEnabled ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700'}`}
              >
                <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${gboardEnabled ? 'left-7' : 'left-1'}`} />
              </button>
            </div>

            <div className="h-px bg-slate-100 dark:bg-zinc-800 w-full" />

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Numbers Row</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Show a dedicated 1–0 number row above the letters
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={showNumberRow}
                onClick={() => {
                  triggerHaptic('light');
                  setShowNumberRow(!showNumberRow);
                }}
                aria-label="Enable numbers row"
                className={`w-12 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${showNumberRow ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700'}`}
              >
                <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${showNumberRow ? 'left-7' : 'left-1'}`} />
              </button>
            </div>

            <div className="h-px bg-slate-100 dark:bg-zinc-800 w-full" />

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Key Borders</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Show a 1px white or dark outline around each key
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={showKeyBorders}
                onClick={() => {
                  triggerHaptic('light');
                  setShowKeyBorders(!showKeyBorders);
                }}
                aria-label="Enable key borders"
                className={`w-12 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${showKeyBorders ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700'}`}
              >
                <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${showKeyBorders ? 'left-7' : 'left-1'}`} />
              </button>
            </div>

            <div className="h-px bg-slate-100 dark:bg-zinc-800 w-full" />

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Glide Typing</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Slide finger across letters to type full words
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={glideEnabled}
                onClick={() => {
                  triggerHaptic('light');
                  setGlideEnabled(!glideEnabled);
                }}
                aria-label="Enable glide typing"
                className={`w-12 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${glideEnabled ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700'}`}
              >
                <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${glideEnabled ? 'left-7' : 'left-1'}`} />
              </button>
            </div>

            <div className="h-px bg-slate-100 dark:bg-zinc-800 w-full" />

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Enable Clipboard</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Keep copied clips accessible inside the keyboard toolbar
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={clipboardEnabled}
                onClick={() => {
                  triggerHaptic('light');
                  setClipboardEnabled(!clipboardEnabled);
                }}
                aria-label="Enable clipboard"
                className={`w-12 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${clipboardEnabled ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700'}`}
              >
                <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${clipboardEnabled ? 'left-7' : 'left-1'}`} />
              </button>
            </div>

            <div className="h-px bg-slate-100 dark:bg-zinc-800 w-full" />

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Enable Emojis</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Show the emoji picker button and categories
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={emojiEnabled}
                onClick={() => {
                  triggerHaptic('light');
                  setEmojiEnabled(!emojiEnabled);
                }}
                aria-label="Enable emojis"
                className={`w-12 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${emojiEnabled ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700'}`}
              >
                <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${emojiEnabled ? 'left-7' : 'left-1'}`} />
              </button>
            </div>
          </div>

          {/* Gboard-Style Keyboard Themes & Custom Background Photo */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-800 flex flex-col gap-3 transition-colors">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm flex items-center gap-1.5">
                  <Palette size={16} className="text-blue-600 dark:text-blue-400" />
                  Keyboard Themes
                </p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Choose a theme, custom color, or photo background
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setShowKbColorPicker((prev) => !prev);
                }}
                className="px-2.5 py-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-[11px] font-bold text-slate-700 dark:text-zinc-200 flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors hover:bg-slate-200/70 dark:hover:bg-zinc-700"
                title="Pick custom color theme"
                aria-expanded={showKbColorPicker}
              >
                <span
                  className="w-4 h-4 rounded-full border border-black/15 dark:border-white/25 shrink-0"
                  style={{
                    background: `conic-gradient(from 0deg, #ff3b30, #ffcc00, #34c759, #00c7be, #007aff, #af52de, #ff2d55, #ff3b30)`,
                  }}
                />
                <span>Color</span>
              </button>
            </div>

            {showKbColorPicker && (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 flex flex-col items-center gap-3">
                <div className="flex items-center justify-between w-full">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-4 h-4 rounded-full border border-black/15 dark:border-white/25"
                      style={{ backgroundColor: customKbColor }}
                    />
                    <span className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                      Custom Keyboard Color
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const custom = buildCustomColorKeyboardTheme(customKbColor, 'Custom Color');
                      addCustomKeyboardTheme(custom);
                      triggerHaptic('medium');
                      setShowKbColorPicker(false);
                    }}
                    className="w-8 h-8 rounded-full bg-[#00A884] hover:brightness-110 active:scale-95 text-white flex items-center justify-center shadow-sm cursor-pointer"
                    title="Apply custom keyboard color"
                    aria-label="Apply custom keyboard color"
                  >
                    <Check size={16} strokeWidth={2.75} />
                  </button>
                </div>
                <CircularColorPicker
                  size={168}
                  value={customKbColor}
                  onChange={(hex) => {
                    setCustomKbColor(hex);
                  }}
                />
              </div>
            )}

            <input
              ref={kbPhotoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleSelectKeyboardPhoto}
            />

            <div className="grid grid-cols-3 gap-2.5">
              {/* Custom Uploaded / Added Themes */}
              {customKeyboardThemes.map((theme) => {
                const selected = keyboardTheme.id === theme.id;
                const photoUrl = theme.kind === 'image' ? customThemeBgUrls[theme.id] : undefined;
                const previewStyle: React.CSSProperties = photoUrl
                  ? {
                      backgroundImage: `url("${photoUrl}")`,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                    }
                  : theme.boardBg.includes('gradient')
                  ? { background: theme.boardBg }
                  : { backgroundColor: theme.boardBg };

                return (
                  <div
                    key={theme.id}
                    onClick={() => {
                      triggerHaptic('light');
                      setKeyboardTheme(theme);
                    }}
                    className={`relative rounded-xl overflow-hidden border-2 cursor-pointer transition-all active:scale-95 ${
                      selected
                        ? 'border-blue-500 ring-2 ring-blue-500/25'
                        : 'border-slate-200 dark:border-zinc-700'
                    }`}
                  >
                    <div style={previewStyle} className="h-14 p-1.5 flex flex-col justify-end gap-1 relative">
                      {theme.kind === 'image' && (
                        <div className="absolute inset-0 bg-black" style={{ opacity: theme.overlayDim ?? 0.3 }} />
                      )}
                      <div className="relative z-10 flex gap-0.5">
                        <span style={{ backgroundColor: theme.keyBg }} className="flex-1 h-2 rounded-sm" />
                        <span style={{ backgroundColor: theme.keyBg }} className="flex-1 h-2 rounded-sm" />
                        <span style={{ backgroundColor: theme.accentBg }} className="w-4 h-2 rounded-full" />
                      </div>
                      {selected && (
                        <div className="absolute top-1 left-1 w-4 h-4 rounded-full bg-blue-500 text-white flex items-center justify-center shadow">
                          <Check size={10} strokeWidth={3} />
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerHaptic('light');
                          removeCustomKeyboardTheme(theme.id);
                        }}
                        className="absolute top-1 right-1 z-20 w-4 h-4 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                        title="Delete custom theme"
                      >
                        <Trash2 size={9} />
                      </button>
                    </div>
                    <div className="px-2 py-1 bg-white dark:bg-zinc-900">
                      <p className="text-[10px] font-bold text-slate-700 dark:text-zinc-200 truncate">
                        {theme.name}
                      </p>
                    </div>
                  </div>
                );
              })}

              {/* Preset Gboard Themes (Default uses current keyboard colors) */}
              {KEYBOARD_THEME_PRESETS.map((theme) => {
                const selected = keyboardTheme.id === theme.id;
                const isDarkMode = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
                const bg = isDarkMode && theme.boardDarkBg ? theme.boardDarkBg : theme.boardBg;
                const kBg = isDarkMode && theme.keyDarkBg ? theme.keyDarkBg : theme.keyBg;
                const aBg = isDarkMode && theme.accentDarkBg ? theme.accentDarkBg : theme.accentBg;
                const bgStyle: React.CSSProperties = bg.includes('gradient')
                  ? { background: bg }
                  : { backgroundColor: bg };

                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setKeyboardTheme(theme);
                    }}
                    className={`rounded-xl overflow-hidden border-2 text-left cursor-pointer transition-all active:scale-95 ${
                      selected
                        ? 'border-blue-500 ring-2 ring-blue-500/25'
                        : 'border-slate-200 dark:border-zinc-700 hover:border-slate-300 dark:hover:border-zinc-600'
                    }`}
                  >
                    <div style={bgStyle} className="h-14 p-1.5 flex flex-col justify-end gap-1 relative">
                      <div className="flex gap-0.5">
                        <span style={{ backgroundColor: kBg }} className="flex-1 h-2 rounded-sm shadow-2xs" />
                        <span style={{ backgroundColor: kBg }} className="flex-1 h-2 rounded-sm shadow-2xs" />
                        <span style={{ backgroundColor: kBg }} className="flex-1 h-2 rounded-sm shadow-2xs" />
                      </div>
                      <div className="flex gap-0.5">
                        <span style={{ backgroundColor: kBg }} className="flex-1 h-2 rounded-sm shadow-2xs" />
                        <span style={{ backgroundColor: aBg }} className="w-4 h-2 rounded-full shadow-2xs" />
                      </div>
                      {selected && (
                        <div className="absolute top-1 right-1 w-4 h-4 rounded-full bg-blue-500 text-white flex items-center justify-center shadow">
                          <Check size={10} strokeWidth={3} />
                        </div>
                      )}
                    </div>
                    <div className="px-2 py-1 bg-white dark:bg-zinc-900">
                      <p className="text-[10px] font-bold text-slate-700 dark:text-zinc-200 truncate">
                        {theme.name}
                      </p>
                    </div>
                  </button>
                );
              })}

              {/* Add Photo Theme Button (opens photo picker -> interactive crop & resize modal) */}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  kbPhotoInputRef.current?.click();
                }}
                className="rounded-xl border-2 border-dashed border-blue-400/70 bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100/70 dark:hover:bg-blue-950/50 flex flex-col items-center justify-center gap-1 min-h-[82px] text-blue-600 dark:text-blue-400 cursor-pointer transition-all active:scale-95"
              >
                <div className="w-8 h-8 rounded-full bg-blue-500/15 flex items-center justify-center">
                  <ImagePlus size={16} />
                </div>
                <span className="text-[10px] font-bold">Add Photo</span>
              </button>
            </div>
          </div>

          {pendingCropImageSrc && (
            <KeyboardPhotoCropModal
              imageSrc={pendingCropImageSrc}
              onCancel={() => setPendingCropImageSrc(null)}
              onConfirm={handleConfirmCroppedKeyboardPhoto}
            />
          )}
        </div>
      )}

      {settingsPage === 'main' && (
      <div className="px-5 pt-2.5 pb-5 flex flex-col gap-3 shrink-0 z-10 bg-slate-50 dark:bg-zinc-950">
        <div className="flex items-center justify-between mb-1">
          <div className="flex flex-col gap-1">
            <h3 className="text-3xl font-black text-slate-800 dark:text-zinc-100 flex items-center gap-2">
              <SettingsIcon size={28} className="text-blue-600 dark:text-blue-400" /> Settings
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium tracking-wide">Manage your app preferences</p>
          </div>
          {onBack && (
            <button onClick={onBack} className="p-3 rounded-full hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-400 transition-colors" title="Go Back">
              <ChevronLeft size={24} />
            </button>
          )}
        </div>

        {/* Account Navigation Card (Key Icon) */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setSettingsPage('account');
          }}
          className="w-full bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-800 flex items-center justify-between hover:border-indigo-300 dark:hover:border-indigo-500 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 shrink-0">
              <KeyRound size={24} />
            </div>
            <div className="text-left min-w-0">
              <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Account</p>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                Auth code, password &amp; security sign out
              </p>
            </div>
          </div>
          <ChevronRight size={20} className="text-slate-400 dark:text-zinc-500 shrink-0" />
        </button>

        {/* Appearance Navigation Card (Paint Palette Icon) */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setSettingsPage('appearance');
          }}
          className="w-full bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-800 flex items-center justify-between hover:border-[#00A884] dark:hover:border-[#00A884] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-[#00A884] shrink-0">
              <Palette size={24} />
            </div>
            <div className="text-left min-w-0">
              <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Appearance</p>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                {activePresetLabel} · Themes, bubble colors &amp; wallpaper
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center -space-x-1.5">
              <span
                className="w-5 h-5 rounded-full border-2 border-white dark:border-zinc-900 shadow-sm"
                style={{ backgroundColor: globalTheme.receivedBubbleColor || '#FFFFFF' }}
              />
              <span
                className="w-5 h-5 rounded-full border-2 border-white dark:border-zinc-900 shadow-sm"
                style={{ backgroundColor: globalTheme.sentBubbleColor || '#00A884' }}
              />
            </div>
            <ChevronRight size={20} className="text-slate-400 dark:text-zinc-500" />
          </div>
        </button>

        {/* Sounds & Haptics Navigation Card */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setSettingsPage('sounds');
          }}
          className="w-full bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-800 flex items-center justify-between hover:border-emerald-300 dark:hover:border-emerald-500 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 shrink-0">
              <Volume2 size={24} />
            </div>
            <div className="text-left min-w-0">
              <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Sounds &amp; Haptics</p>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                Customize notification tones and vibration feel
              </p>
            </div>
          </div>
          <ChevronRight size={20} className="text-slate-400 dark:text-zinc-500 shrink-0" />
        </button>
        
        {/* Notifications Card */}
        <div className="bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-800 flex flex-col gap-4 transition-colors">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <Bell size={24} />
            </div>
            <div>
              <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Notification Management</p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">Enable alerts for all security events</p>
            </div>
          </div>
          
          <div className="flex items-center justify-between py-1 px-1">
            <span className="text-xs font-bold text-slate-700 dark:text-zinc-200">Push Notifications</span>
            <button 
              onClick={toggleNotifications}
              className={`w-12 h-6 rounded-full transition-colors relative ${notificationsEnabled ? 'bg-indigo-500' : 'bg-slate-300 dark:bg-zinc-700'}`}
            >
              <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${notificationsEnabled ? 'left-7' : 'left-1'}`} />
            </button>
          </div>

          <div className="flex items-center justify-between py-1 px-1">
            <span className="text-xs font-bold text-slate-700 dark:text-zinc-200">Sound Effects</span>
            <button 
              onClick={toggleSounds}
              className={`w-12 h-6 rounded-full transition-colors relative ${soundsEnabled ? 'bg-indigo-500' : 'bg-slate-300 dark:bg-zinc-700'}`}
            >
              <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${soundsEnabled ? 'left-7' : 'left-1'}`} />
            </button>
          </div>
        </div>

        {/* Dark Theme Card */}
        <div className="bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-800 flex flex-col gap-4 transition-colors">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-full transition-colors ${darkEnabled ? 'bg-slate-800 dark:bg-zinc-800' : 'bg-slate-100'}`}>
                {darkEnabled ? (
                  <Moon size={24} className="text-amber-400" />
                ) : (
                  <Sun size={24} className="text-amber-500" />
                )}
              </div>
              <div>
                <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Dark Theme</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">Switch between dark and light themes</p>
              </div>
            </div>
            <div>
              <button 
                onClick={handleToggleDarkTheme}
                className={`w-12 h-6 rounded-full transition-colors relative ${darkEnabled ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-zinc-700'}`}
              >
                <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${darkEnabled ? 'left-7' : 'left-1'}`} />
              </button>
            </div>
          </div>
          <div className="h-px bg-slate-100 dark:bg-zinc-800 w-full" />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-full transition-colors ${syncWithOs ? 'bg-indigo-100 dark:bg-indigo-950/60' : 'bg-slate-100 dark:bg-zinc-800'}`}>
                <Globe size={24} className={syncWithOs ? "text-indigo-600 dark:text-indigo-400" : "text-slate-400 dark:text-zinc-500"} />
              </div>
              <div>
                <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Sync with OS Theme</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">Automatically match system appearance</p>
              </div>
            </div>
            <div>
              <button 
                onClick={handleToggleSyncWithOs}
                className={`w-12 h-6 rounded-full transition-colors relative ${syncWithOs ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-zinc-700'}`}
              >
                <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${syncWithOs ? 'left-7' : 'left-1'}`} />
              </button>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-full transition-colors ${bioEnabled ? 'bg-blue-100 dark:bg-blue-950/60' : 'bg-slate-100 dark:bg-zinc-800'}`}>
              <Fingerprint size={24} className={bioEnabled ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-zinc-500'} />
            </div>
            <div>
              <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Fingerprint Login</p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">Use biometric auth to login quickly</p>
            </div>
          </div>
          <div>
            <button 
              disabled={!bioAvailable}
              onClick={handleToggleBio}
              className={`w-12 h-6 rounded-full transition-colors relative ${bioEnabled ? 'bg-blue-500' : 'bg-slate-300 dark:bg-zinc-700'}`}
            >
              <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${bioEnabled ? 'left-7' : 'left-1'}`} />
            </button>
          </div>
        </div>

        {/* In-App Keyboard Navigation Card */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setSettingsPage('keyboard');
          }}
          className="w-full bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-800 flex items-center justify-between hover:border-blue-300 dark:hover:border-blue-500 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className={`p-2 rounded-full transition-colors shrink-0 ${gboardEnabled ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400' : 'bg-slate-100 dark:bg-zinc-800 text-slate-400 dark:text-zinc-500'}`}>
              <Keyboard size={24} />
            </div>
            <div className="text-left min-w-0">
              <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">In-App Keyboard</p>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                {gboardEnabled ? 'On' : 'Off'} · Key borders, clipboard &amp; emojis
              </p>
            </div>
          </div>
          <ChevronRight size={20} className="text-slate-400 dark:text-zinc-500 shrink-0" />
        </button>

        {/* PWA App Installation Card */}
        <div className="bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-800 flex flex-col gap-3 transition-colors">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-full transition-colors ${isPwaInstalled ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400' : 'bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'}`}>
                {isPwaInstalled ? <Check size={24} /> : <Download size={24} />}
              </div>
              <div>
                <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">
                  {isPwaInstalled ? 'Installed Application' : 'Install Home Security App'}
                </p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  {isPwaInstalled 
                    ? 'Running in fullscreen standalone app mode' 
                    : 'Add to Home Screen or Desktop without browser address bar'}
                </p>
              </div>
            </div>
            {!isPwaInstalled && (
              <button
                onClick={handleInstallPWA}
                className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-bold transition-all shadow-sm flex items-center gap-1.5"
              >
                <Download size={14} />
                <span>Install</span>
              </button>
            )}
            {isPwaInstalled && (
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold border border-emerald-200 dark:border-emerald-800">
                Active
              </span>
            )}
          </div>
          {installStatus && (
            <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 text-center animate-fade-in">
              {installStatus}
            </p>
          )}
        </div>



        {/* Generate Token Card for Owners */}
        {isOwner && (
          <div className="bg-white dark:bg-zinc-800 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-700 flex flex-col gap-4 transition-colors">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-full bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400">
                <KeyRound size={24} />
              </div>
              <div>
                <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Generate Token</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">Create a new access token</p>
              </div>
            </div>
            
            {generatedTokenString && (
              <div className="bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-xl p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-mono text-slate-600 dark:text-zinc-300 break-all overflow-hidden line-clamp-2">
                    {generatedTokenString}
                  </p>
                  <button 
                    onClick={handleCopyToken}
                    className="p-2 rounded-lg bg-slate-200 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-300 dark:hover:bg-zinc-700 transition-colors shrink-0"
                  >
                    {tokenCopied ? <Check size={16} className="text-emerald-500" /> : <Copy size={16} />}
                  </button>
                </div>
                {timeLeft && (
                  <div className="flex items-center gap-1 mt-1 text-xs font-medium text-amber-600 dark:text-amber-500 bg-amber-50 dark:bg-amber-900/20 px-2 py-1 rounded-md w-fit">
                    <Clock size={12} />
                    <span>Expires in: {timeLeft}</span>
                  </div>
                )}
              </div>
            )}

            <button 
              onClick={handleGenerateToken}
              disabled={generatingToken}
              className={`w-full font-bold text-sm rounded-xl py-3 flex items-center justify-center gap-2 transition-all ${
                generatingToken
                  ? 'bg-slate-100 dark:bg-zinc-700 text-slate-400 dark:text-zinc-500 cursor-not-allowed'
                  : 'bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:bg-slate-800 dark:hover:bg-zinc-200 active:scale-[0.98]'
              }`}
            >
              {generatingToken ? (
                <>
                  <LoaderCircle size={18} className="animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <KeyRound size={18} />
                  {generatedTokenString ? 'Generate New Token' : 'Generate Token'}
                </>
              )}
            </button>
          </div>
        )}

        {/* Device Sessions Activity for Owners */}
        {isOwner && ownerSessions.length > 0 && (
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-zinc-800 flex flex-col gap-3.5 transition-colors">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
                  <Monitor size={22} />
                </div>
                <div>
                  <p className="font-bold text-slate-900 dark:text-zinc-100 text-sm">Device Sessions</p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">Recent sign-in & session activity</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem('owner_device_sessions');
                  setOwnerSessions([]);
                }}
                className="text-[11px] font-bold text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 transition-colors cursor-pointer"
              >
                Clear
              </button>
            </div>

            <div className="flex flex-col gap-2.5">
              {ownerSessions.map((session) => {
                const isBusy = sessionActionBusy === session.sessionId;
                return (
                  <div
                    key={session.sessionId}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-100 dark:border-zinc-700/50 flex flex-col gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="p-2 rounded-lg bg-slate-200/70 dark:bg-zinc-700/60 text-slate-700 dark:text-zinc-200 shrink-0">
                          {String(session.deviceType || '').toLowerCase() === 'mobile' ? (
                            <Smartphone size={16} />
                          ) : (
                            <Laptop size={16} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-zinc-100 truncate">
                            {session.deviceName || session.deviceModel || 'Unknown Device'}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                            {[session.browserName, session.browserVersion, session.operatingSystem].filter(Boolean).join(' · ') || 'Browser session'}
                          </p>
                          {(session.ipAddress || session.countryCode) && (
                            <p className="text-[10px] text-slate-400 dark:text-zinc-500 mt-0.5 truncate">
                              {[session.ipAddress, session.countryCode].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                          session.isRevoked
                            ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                            : session.isTrusted
                            ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {session.isRevoked ? 'Revoked' : session.isTrusted ? 'Trusted' : session.eventType || 'Pending'}
                      </span>
                    </div>

                    {!session.isRevoked && (
                      <div className="flex gap-2">
                        {!session.isTrusted && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleOwnerSessionAction(session.sessionId, 'accept')}
                            className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            {isBusy ? 'Processing...' : 'Accept'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleOwnerSessionAction(session.sessionId, 'revoke')}
                          className="flex-1 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {isBusy ? 'Processing...' : 'Revoke'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

      </div>
      )}

      <AnimatePresence>
        {/* Password Modal */}
        {showPassModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[90] flex items-center justify-center p-4">
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 w-full max-w-sm max-h-[90dvh] overflow-y-auto flex flex-col shadow-2xl relative"
            >
              <button onClick={() => setShowPassModal(false)} className="absolute top-4 right-4 text-zinc-400 hover:text-zinc-600 dark:text-zinc-500 dark:hover:text-zinc-300">
                <X size={20} />
              </button>
              <div className="flex items-center gap-3 mb-6">
                <div className="p-2 rounded-full bg-rose-100 dark:bg-rose-950/60"><Lock size={20} className="text-rose-600 dark:text-rose-400" /></div>
                <h2 className="text-lg font-black text-slate-900 dark:text-zinc-100">Change Password</h2>
              </div>

              {successMsg ? (
                <div className="flex flex-col items-center justify-center py-8">
                  <CheckCircle size={48} className="text-emerald-500 mb-4" />
                  <p className="font-bold text-emerald-600 dark:text-emerald-400 text-center">{successMsg}</p>
                </div>
              ) : (
                <form autoComplete="off" onSubmit={handlePasswordSubmit} noValidate className="flex flex-col gap-4">
                  <ModalInput
                    label="Current Password"
                    type="password"
                    value={pPassword}
                    onChange={e => setPPassword(e.target.value)}
                    placeholder="Enter current password"
                    error={pAttempted && !pPassword}
                  />
                  <ModalInput
                    label="Token Code"
                    type="text"
                    value={pToken}
                    onChange={e => setPToken(e.target.value)}
                    placeholder="Enter token code"
                    error={pAttempted && !pToken}
                  />
                  <ModalInput
                    label="Authorization Code"
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={pAuthCode}
                    onChange={e => setPAuthCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="Current 6-digit Code"
                    error={pAttempted && !pAuthCode}
                  />
                  <ModalInput
                    label="New Password"
                    type="password"
                    value={pNewPass}
                    onChange={e => setPNewPass(e.target.value)}
                    placeholder="Enter new password"
                    error={pAttempted && !pNewPass}
                  />
                  <ModalInput
                    label="Confirm Password"
                    type="password"
                    value={pConfPass}
                    onChange={e => setPConfPass(e.target.value)}
                    placeholder="Confirm new password"
                    error={pAttempted && !pConfPass}
                  />
                  
                  {errorMsg && <p className="text-xs font-bold text-red-500 text-center">{errorMsg}</p>}
                  
                  <button type="submit" disabled={loading} className="w-full bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-bold text-sm rounded-xl py-3.5 mt-2 flex items-center justify-center gap-2 disabled:opacity-70">
                    {loading ? <LoaderCircle size={16} className="animate-spin" /> : 'Submit'}
                  </button>
                </form>
              )}
            </motion.div>
          </div>
        )}

        {/* Auth Code Modal */}
        {showAuthModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[90] flex items-center justify-center p-4">
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 w-full max-w-sm flex flex-col shadow-2xl relative"
            >
              <button onClick={() => setShowAuthModal(false)} className="absolute top-4 right-4 text-zinc-400 hover:text-zinc-600 dark:text-zinc-500 dark:hover:text-zinc-300">
                <X size={20} />
              </button>
              <div className="flex items-center gap-3 mb-6">
                <div className="p-2 rounded-full bg-indigo-100 dark:bg-indigo-950/60"><KeyRound size={20} className="text-indigo-600 dark:text-indigo-400" /></div>
                <h2 className="text-lg font-black text-slate-900 dark:text-zinc-100">Change Authorization Code</h2>
              </div>

              {successMsg ? (
                <div className="flex flex-col items-center justify-center py-8">
                  <CheckCircle size={48} className="text-emerald-500 mb-4" />
                  <p className="font-bold text-emerald-600 dark:text-emerald-400 text-center">{successMsg}</p>
                </div>
              ) : (
                <form autoComplete="off" onSubmit={handleAuthSubmit} noValidate className="flex flex-col gap-4">
                  <ModalInput
                    label="Token Code"
                    type="text"
                    value={aToken}
                    onChange={e => setAToken(e.target.value)}
                    placeholder="Enter token code"
                    error={aAttempted && !aToken}
                  />
                  <ModalInput
                    label="Password"
                    type="password"
                    value={aPass}
                    onChange={e => setAPass(e.target.value)}
                    placeholder="Current Account Password"
                    error={aAttempted && !aPass}
                  />
                  <ModalInput
                    label="New Authorization Code"
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={aNewAuth}
                    onChange={e => setANewAuth(e.target.value.replace(/\D/g, ''))}
                    placeholder="Enter new 6-digit code"
                    error={aAttempted && !aNewAuth}
                  />
                  <ModalInput
                    label="Confirm Authorization Code"
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={aConfAuth}
                    onChange={e => setAConfAuth(e.target.value.replace(/\D/g, ''))}
                    placeholder="Confirm new 6-digit code"
                    error={aAttempted && !aConfAuth}
                  />
                  
                  {errorMsg && <p className="text-xs font-bold text-red-500 text-center">{errorMsg}</p>}
                  
                  <button type="submit" disabled={loading} className="w-full bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-bold text-sm rounded-xl py-3.5 mt-2 flex items-center justify-center gap-2 disabled:opacity-70">
                    {loading ? <LoaderCircle size={16} className="animate-spin" /> : 'Submit'}
                  </button>
                </form>
              )}
            </motion.div>
          </div>
        )}
        {/* Standard logout confirmation modal (current device) */}
        {showLogoutConfirm && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[90] flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 w-full max-w-sm flex flex-col shadow-2xl relative"
            >
              <button
                onClick={() => setShowLogoutConfirm(false)}
                disabled={isLoggingOut}
                className="absolute top-4 right-4 text-zinc-400 hover:text-zinc-600 dark:text-zinc-500 dark:hover:text-zinc-300"
              >
                <X size={20} />
              </button>

              <div className="flex flex-col items-center text-center mb-6">
                <div className="p-3.5 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 mb-3">
                  <LogOut size={28} />
                </div>
                <h2 className="text-lg font-black text-slate-900 dark:text-zinc-100 mb-1.5">
                  Log Out of This Device
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed max-w-xs">
                  Are you sure you want to log out? You will be disconnected from live updates and required to sign in again.
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={async () => {
                    triggerHaptic('heavy');
                    setIsLoggingOut(true);
                    try {
                      const details = getUserDetails();
                      const personId = Number(details?.id || details?.Id || details?.personId || details?.PersonId || 0);
                      if (personId) {
                        try {
                          if (homeSecurityHubConnection && String(homeSecurityHubConnection.state) === 'Connected') {
                            await homeSecurityHubConnection.invoke('UserOffline', personId);
                          }
                        } catch (hubErr) {
                          console.warn('Could not invoke UserOffline via SignalR:', hubErr);
                        }
                      }
                      setShowLogoutConfirm(false);
                      if (onLogout) {
                        await onLogout(false);
                      } else {
                        window.dispatchEvent(new Event('app_logout'));
                      }
                    } finally {
                      setIsLoggingOut(false);
                    }
                  }}
                  className="w-full py-3.5 rounded-xl bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white font-bold text-xs transition-all shadow-sm flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                >
                  {isLoggingOut ? <LoaderCircle size={16} className="animate-spin" /> : <LogOut size={16} />}
                  <span>{isLoggingOut ? 'Logging out...' : 'Confirm Logout'}</span>
                </button>
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={() => setShowLogoutConfirm(false)}
                  className="w-full py-3 rounded-xl border border-slate-300 dark:border-zinc-700 font-bold text-xs text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Logout from all devices confirmation modal */}
        {showLogoutDevicesConfirm && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[90] flex items-center justify-center p-4">
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 w-full max-w-sm flex flex-col shadow-2xl relative"
            >
              <button 
                onClick={() => setShowLogoutDevicesConfirm(false)} 
                className="absolute top-4 right-4 text-zinc-400 hover:text-zinc-600 dark:text-zinc-500 dark:hover:text-zinc-300"
              >
                <X size={20} />
              </button>
              
              <div className="flex flex-col items-center text-center mb-6">
                <div className="p-3.5 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 mb-3">
                  <Smartphone size={28} />
                </div>
                <h2 className="text-lg font-black text-slate-900 dark:text-zinc-100 mb-1.5">
                  Logout from All Devices
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed max-w-xs">
                  Are you sure you want to log out from all devices? All active sessions for this account will be invalidated, and you will need to verify with your authorization code.
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <button
                  onClick={() => {
                    setShowLogoutDevicesConfirm(false);
                    setPendingAction('logoutDevices');
                    setShowConfirmModal(true);
                  }}
                  className="w-full py-3.5 rounded-xl bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white font-bold text-xs transition-all shadow-sm flex items-center justify-center gap-2"
                >
                  <LogOut size={16} />
                  <span>Confirm Logout</span>
                </button>
                <button
                  onClick={() => setShowLogoutDevicesConfirm(false)}
                  className="w-full py-3 rounded-xl border border-slate-300 dark:border-zinc-700 font-bold text-xs text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Logout all users confirmation modal (Owner only) */}
        {showLogoutAllUsersConfirm && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[90] flex items-center justify-center p-4">
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 w-full max-w-sm flex flex-col shadow-2xl relative"
            >
              <button 
                onClick={() => setShowLogoutAllUsersConfirm(false)} 
                className="absolute top-4 right-4 text-zinc-400 hover:text-zinc-600 dark:text-zinc-500 dark:hover:text-zinc-300"
              >
                <X size={20} />
              </button>
              
              <div className="flex flex-col items-center text-center mb-6">
                <div className="p-3.5 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 mb-3">
                  <ShieldAlert size={28} />
                </div>
                <h2 className="text-lg font-black text-slate-900 dark:text-zinc-100 mb-1.5">
                  Log Out All Users
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed max-w-xs">
                  Are you sure you want to log out all users across the system? Every user session will be immediately disconnected. You will need to verify with your authorization code.
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <button
                  onClick={() => {
                    setShowLogoutAllUsersConfirm(false);
                    setPendingAction('logoutAllUsers');
                    setShowConfirmModal(true);
                  }}
                  className="w-full py-3.5 rounded-xl bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white font-bold text-xs transition-all shadow-sm flex items-center justify-center gap-2"
                >
                  <ShieldAlert size={16} />
                  <span>Confirm Logout All Users</span>
                </button>
                <button
                  onClick={() => setShowLogoutAllUsersConfirm(false)}
                  className="w-full py-3 rounded-xl border border-slate-300 dark:border-zinc-700 font-bold text-xs text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Confirm Auth Modal Triggered by Submit */}
      <AnimatePresence>
        {showConfirmModal && (
          <ConfirmAuthModal 
            onSuccess={executePendingAction} 
            onCancel={() => { setShowConfirmModal(false); setPendingAction(null); }} 
          />
        )}
      </AnimatePresence>
    </div>
  );
}

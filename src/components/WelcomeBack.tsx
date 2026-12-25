import { useState, useEffect, useCallback, useRef } from 'react';
import { Delete, Fingerprint, KeyRound, LoaderCircle, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';
import ShieldHLogo from './ShieldHLogo';
import { AuthImage } from './AuthMedia';
import { FilePriority } from '../utils/fileLoader';
import {
  authenticateBiometric,
  getBiometricStoredToken,
  getBiometricUserProfile,
  isBiometricEnabled,
  resolveCurrentUserProfile,
  saveBiometricStoredToken,
  BiometricUserProfile,
} from '../utils/biometrics';
import { getUserDetails, saveToken, saveUserDetails, verifyAuthCode } from '../utils/api';
import { triggerHaptic } from '../utils/haptics';

interface WelcomeBackProps {
  onVerified: () => void | Promise<void>;
  onUsePassword: () => void;
  isQuickLock?: boolean;
}

export default function WelcomeBack({ onVerified, onUsePassword, isQuickLock = false }: WelcomeBackProps) {
  const [profile] = useState<BiometricUserProfile>(() => {
    const storedProfile = getBiometricUserProfile();
    const userDetails = getUserDetails();
    const liveResolved = resolveCurrentUserProfile(userDetails);
    if (storedProfile) {
      return {
        ...liveResolved,
        ...storedProfile,
        name:
          storedProfile.name && storedProfile.name !== 'User'
            ? storedProfile.name
            : liveResolved.name,
        userName: storedProfile.userName || liveResolved.userName,
        imageUrl: storedProfile.imageUrl || liveResolved.imageUrl,
        cachedAvatarDataUrl: storedProfile.cachedAvatarDataUrl,
      };
    }
    return liveResolved;
  });

  const [authMode, setAuthMode] = useState<'fingerprint' | 'pin'>('fingerprint');
  const [isVerifying, setIsVerifying] = useState(false);
  const [biometricFailed, setBiometricFailed] = useState(false);
  const [error, setError] = useState('');

  // PIN fallback states
  const [pinCode, setPinCode] = useState('');
  const [pinLoading, setPinLoading] = useState(false);
  const [pinError, setPinError] = useState('');

  const attemptedAutoRef = useRef(false);

  const handleVerifyFingerprint = useCallback(async (isAutoAttempt = false) => {
    if (isVerifying || pinLoading) return;
    setError('');
    setIsVerifying(true);
    if (!isAutoAttempt) {
      triggerHaptic('medium');
    }

    try {
      const bioToken = isQuickLock
        ? (getBiometricStoredToken() || localStorage.getItem('auth_token'))
        : getBiometricStoredToken();
      if (!bioToken) {
        triggerHaptic('warning');
        setBiometricFailed(true);
        setError('Biometric session expired. Use your PIN or sign in with password.');
        setIsVerifying(false);
        return;
      }

      const success = await authenticateBiometric(profile.userName || profile.name);
      if (success) {
        triggerHaptic('success');
        await onVerified();
      } else {
        triggerHaptic('warning');
        setBiometricFailed(true);
        setError(
          isAutoAttempt
            ? 'Fingerprint verification did not complete. Retry below or use your PIN.'
            : 'Fingerprint verification failed or was cancelled. You can use your PIN instead.'
        );
        setIsVerifying(false);
      }
    } catch {
      triggerHaptic('warning');
      setBiometricFailed(true);
      setError('Could not complete fingerprint verification. Try again or use your PIN.');
      setIsVerifying(false);
    }
  }, [isVerifying, pinLoading, onVerified, profile.name, profile.userName, isQuickLock]);

  useEffect(() => {
    if (attemptedAutoRef.current) return;
    attemptedAutoRef.current = true;
    const timer = window.setTimeout(() => {
      handleVerifyFingerprint(true);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [handleVerifyFingerprint]);

  const handlePinKeypad = useCallback(async (key: string) => {
    if (pinLoading) return;
    triggerHaptic('light');

    if (key === 'backspace') {
      setPinCode((prev) => prev.slice(0, -1));
      setPinError('');
      return;
    }

    if (!/^\d$/.test(key) || pinCode.length >= 6) return;

    const nextCode = pinCode + key;
    setPinCode(nextCode);
    setPinError('');

    if (nextCode.length === 6) {
      const bioToken = getBiometricStoredToken() || localStorage.getItem('auth_token') || '';
      if (!bioToken) {
        triggerHaptic('warning');
        setPinError('Session expired. Please sign in with your password.');
        setPinCode('');
        return;
      }

      setPinLoading(true);
      try {
        const res = await verifyAuthCode(nextCode, bioToken);
        const isVerified =
          typeof res === 'boolean'
            ? res
            : Boolean(res?.status === true || res?.Status === true || res?.success === true || res?.Success === true);

        if (isVerified) {
          triggerHaptic('success');
          const newToken =
            res?.token ??
            res?.Token ??
            res?.data?.token ??
            res?.Data?.Token ??
            res?.result?.token ??
            res?.Result?.Token;
          if (newToken) {
            saveToken(newToken);
            if (!isQuickLock || isBiometricEnabled()) {
              saveBiometricStoredToken(newToken);
            }
          } else {
            saveToken(bioToken);
          }

          const updatedUser = res?.data ?? res?.Data ?? res?.result ?? res?.Result;
          if (updatedUser && typeof updatedUser === 'object' && !('token' in updatedUser || 'Token' in updatedUser)) {
            const existing = getUserDetails() || profile.userDetails || {};
            saveUserDetails({ ...existing, ...updatedUser });
          }

          await onVerified();
        } else {
          triggerHaptic('warning');
          const msg =
            typeof res === 'object' && res !== null
              ? res.message || res.Message || 'Invalid security PIN'
              : 'Invalid security PIN';
          setPinError(msg);
          setPinCode('');
        }
      } catch (err: any) {
        triggerHaptic('warning');
        const status = err?.response?.status;
        if (status === 401) {
          setPinError('Session expired. Please sign in with your password.');
        } else {
          setPinError(
            err?.response?.data?.message ||
              err?.response?.data?.Message ||
              'PIN verification failed. Please try again.'
          );
        }
        setPinCode('');
      } finally {
        setPinLoading(false);
      }
    }
  }, [pinCode, pinLoading, onVerified, profile.userDetails, isQuickLock]);

  useEffect(() => {
    if (authMode !== 'pin') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handlePinKeypad(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handlePinKeypad('backspace');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authMode, handlePinKeypad]);

  const displayName = profile.name || profile.userName || 'User';
  const avatarSrc = profile.cachedAvatarDataUrl || profile.imageUrl;

  const initialsFallback = (
    <span className="text-3xl font-black uppercase text-white select-none">
      {displayName.charAt(0)}
    </span>
  );

  return (
    <div className="flex h-full w-full flex-col bg-zinc-50 dark:bg-zinc-950 justify-center px-6">
      <div className="flex flex-col gap-6 w-full max-w-sm mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-7 sm:p-8 shadow-2xl rounded-2xl flex flex-col items-center text-center"
        >
          {/* App Brand Mark */}
          <div className="flex items-center justify-center gap-2.5 mb-5 select-none">
            <div className="p-1.5 bg-black rounded-xl border border-zinc-700 shadow-md flex items-center justify-center">
              <ShieldHLogo size={22} />
            </div>
            <span className="text-xl font-black tracking-tight text-zinc-900 dark:text-white">
              Home Security
            </span>
          </div>

          {/* Saved User Profile Avatar */}
          <div className="relative mb-4 flex items-center justify-center">
            <motion.div
              aria-hidden="true"
              animate={{ scale: [0.92, 1.18, 0.92], opacity: [0.32, 0.72, 0.32] }}
              transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute -inset-2.5 rounded-full blur-md bg-emerald-400/35 dark:bg-emerald-400/30"
            />
            <motion.div
              aria-hidden="true"
              animate={{ scale: [0.98, 1.24, 0.98], opacity: [0.55, 0, 0.55] }}
              transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute -inset-1 rounded-full border-2 border-emerald-400/45 dark:border-emerald-300/40"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.88 }}
              animate={{ opacity: 1, scale: [1, 1.055, 1] }}
              transition={{
                opacity: { duration: 0.35, ease: 'easeOut' },
                scale: { duration: 2.8, repeat: Infinity, ease: 'easeInOut' },
              }}
              className="relative"
            >
              <div
                className={`${
                  authMode === 'pin' ? 'w-16 h-16' : 'w-24 h-24'
                } rounded-full bg-zinc-900 dark:bg-zinc-800 border-2 border-zinc-900 dark:border-zinc-200 shadow-[0_0_24px_rgba(16,185,129,0.3)] overflow-hidden flex items-center justify-center transition-all`}
              >
                {profile.cachedAvatarDataUrl ? (
                  <img
                    src={profile.cachedAvatarDataUrl}
                    alt={displayName}
                    className="w-full h-full object-cover"
                  />
                ) : avatarSrc ? (
                  <AuthImage
                    src={avatarSrc}
                    priority={FilePriority.NORMAL}
                    alt={displayName}
                    className="w-full h-full object-cover"
                    fallback={
                      <span className={`${authMode === 'pin' ? 'text-xl' : 'text-3xl'} font-black uppercase text-white select-none`}>
                        {displayName.charAt(0)}
                      </span>
                    }
                  />
                ) : (
                  authMode === 'pin' ? (
                    <span className="text-xl font-black uppercase text-white select-none">
                      {displayName.charAt(0)}
                    </span>
                  ) : (
                    initialsFallback
                  )
                )}
              </div>
              <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-emerald-600 border-2 border-white dark:border-zinc-900 flex items-center justify-center text-white shadow-sm">
                {authMode === 'pin' ? <KeyRound size={13} /> : <ShieldCheck size={15} />}
              </div>
            </motion.div>
          </div>

          <p className="text-xs font-bold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
            {isQuickLock ? 'App locked' : 'Welcome back'}
          </p>
          <h2 className="text-2xl font-black text-zinc-900 dark:text-zinc-100 mt-1 truncate max-w-full">
            {displayName}
          </h2>
          {profile.userName && profile.userName !== displayName && (
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mt-0.5">
              @{profile.userName}
            </p>
          )}

          {authMode === 'fingerprint' ? (
            <>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-4 mb-6 leading-relaxed max-w-[260px]">
                {isQuickLock
                  ? 'Verify your fingerprint to unlock Home Security.'
                  : 'Verify your fingerprint to unlock your Home Security dashboard.'}
              </p>

              <button
                type="button"
                disabled={isVerifying}
                onClick={() => handleVerifyFingerprint(false)}
                className="w-full py-3.5 px-4 rounded-xl bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-zinc-200 active:scale-[0.98] text-white dark:text-zinc-900 font-bold text-sm flex items-center justify-center gap-2.5 shadow-md transition-all cursor-pointer disabled:opacity-60"
              >
                {isVerifying ? (
                  <>
                    <LoaderCircle size={20} className="animate-spin" />
                    <span>Verifying Fingerprint...</span>
                  </>
                ) : (
                  <>
                    <Fingerprint size={22} />
                    <span>Verify with Fingerprint</span>
                  </>
                )}
              </button>

              {biometricFailed && !isVerifying && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setPinCode('');
                    setPinError('');
                    setAuthMode('pin');
                  }}
                  className="mt-3 w-full py-3 px-4 rounded-xl border-2 border-zinc-900 dark:border-zinc-200 bg-transparent hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-[0.98] text-zinc-900 dark:text-zinc-100 font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <KeyRound size={18} />
                  <span>Use PIN instead</span>
                </button>
              )}

              {error && (
                <p className="text-xs font-bold text-rose-600 dark:text-rose-400 mt-3 leading-snug">
                  {error}
                </p>
              )}
            </>
          ) : (
            <div className="w-full flex flex-col items-center mt-3">
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-4 leading-relaxed max-w-[260px]">
                {isQuickLock
                  ? 'Enter your 6-digit security PIN to unlock Home Security.'
                  : 'Enter your 6-digit security PIN to unlock your Home Security dashboard.'}
              </p>

              {/* 6-digit PIN Indicator Boxes */}
              <div className="flex gap-2 mb-3">
                {[0, 1, 2, 3, 4, 5].map((index) => (
                  <div
                    key={index}
                    className={`w-10 h-12 border-2 rounded-xl flex items-center justify-center text-xl font-black transition-colors
                      ${
                        pinCode.length === index
                          ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                          : pinCode.length > index
                          ? 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/50 text-zinc-300 dark:text-zinc-600'
                      }
                      ${pinError ? 'border-rose-400 dark:border-rose-600 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400' : ''}`}
                  >
                    {pinCode[index] ? '•' : ''}
                  </div>
                ))}
              </div>

              <div className="min-h-[20px] mb-3 flex items-center justify-center">
                {pinError ? (
                  <p className="text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center justify-center gap-1 leading-snug">
                    <ShieldAlert size={14} className="shrink-0" />
                    <span>{pinError}</span>
                  </p>
                ) : pinLoading ? (
                  <p className="text-zinc-500 dark:text-zinc-400 text-xs font-bold flex items-center justify-center gap-1.5">
                    <LoaderCircle size={14} className="animate-spin" />
                    <span>Verifying PIN...</span>
                  </p>
                ) : null}
              </div>

              {/* Numeric Keypad */}
              <div className="grid grid-cols-3 gap-2.5 w-full max-w-[240px]">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => handlePinKeypad(num.toString())}
                    disabled={pinLoading}
                    className="h-12 w-12 mx-auto rounded-full border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 active:scale-95 flex items-center justify-center text-lg font-bold transition-all cursor-pointer disabled:opacity-50"
                  >
                    {num}
                  </button>
                ))}
                <div className="h-12 w-12 mx-auto" />
                <button
                  type="button"
                  onClick={() => handlePinKeypad('0')}
                  disabled={pinLoading}
                  className="h-12 w-12 mx-auto rounded-full border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 active:scale-95 flex items-center justify-center text-lg font-bold transition-all cursor-pointer disabled:opacity-50"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => handlePinKeypad('backspace')}
                  disabled={pinLoading}
                  aria-label="Backspace"
                  className="h-12 w-12 mx-auto rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 flex items-center justify-center text-zinc-600 dark:text-zinc-400 transition-all cursor-pointer disabled:opacity-50"
                >
                  <Delete size={20} />
                </button>
              </div>

              <button
                type="button"
                disabled={pinLoading}
                onClick={() => {
                  triggerHaptic('light');
                  setPinError('');
                  setPinCode('');
                  setAuthMode('fingerprint');
                }}
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                <Fingerprint size={14} />
                <span>Try Fingerprint again</span>
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={isVerifying || pinLoading}
            onClick={() => {
              triggerHaptic('light');
              onUsePassword();
            }}
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Lock size={13} />
            <span>Sign in with password instead</span>
          </button>
        </motion.div>
      </div>
    </div>
  );
}

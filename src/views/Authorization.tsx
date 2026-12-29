import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { ShieldAlert, LoaderCircle, KeyRound, Delete, CheckCircle } from 'lucide-react';
import { verifyAuthCode, saveToken, saveUserDetails, getUserDetails } from '../utils/api';
import { extractDeviceSessionIdsFromPayload, saveCurrentDeviceSessionIds } from '../utils/deviceInfo';
import { resolveCurrentUserProfile, getBiometricUserProfile } from '../utils/biometrics';
import { AuthImage } from '../components/AuthMedia';
import { FilePriority } from '../utils/fileLoader';
import { triggerHaptic } from '../utils/haptics';

export default function Authorization({ onSuccess, onFailMax }: { onSuccess: () => void, onFailMax: () => void }) {
  const [authCode, setAuthCode] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [attempts, setAttempts] = useState(0);
  const [success, setSuccess] = useState(false);
  const [userName, setUserName] = useState('');
  const [userAvatar, setUserAvatar] = useState<string | undefined>(undefined);
  const [cachedAvatarDataUrl, setCachedAvatarDataUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    const syncProfile = () => {
      const userDetails = getUserDetails();
      const resolved = resolveCurrentUserProfile(userDetails);
      const bioProfile = getBiometricUserProfile();
      const preferredName =
        (resolved.name && resolved.name !== 'User' ? resolved.name : '') ||
        resolved.userName ||
        userDetails?.fullName ||
        userDetails?.FullName ||
        userDetails?.userName ||
        userDetails?.UserName ||
        'User';
      setUserName(preferredName);
      setUserAvatar(resolved.imageUrl || bioProfile?.imageUrl);
      if (bioProfile?.cachedAvatarDataUrl && (!resolved.imageUrl || bioProfile.imageUrl === resolved.imageUrl)) {
        setCachedAvatarDataUrl(bioProfile.cachedAvatarDataUrl);
      }
    };

    syncProfile();
    window.addEventListener('app_names_updated', syncProfile);
    return () => window.removeEventListener('app_names_updated', syncProfile);
  }, []);

  const MAX_ATTEMPTS = 3;

  const handleKeypad = async (key: string) => {
    if (authLoading || success) return;
    triggerHaptic('light');
    if (key === 'backspace') {
      setAuthCode(prev => prev.slice(0, -1));
      setAuthError('');
    } else {
      if (authCode.length < 6) {
        const newCode = authCode + key;
        setAuthCode(newCode);
        if (newCode.length === 6) {
          setAuthLoading(true);
          setAuthError('');
          try {
            const res = await verifyAuthCode(newCode);
            const isVerified = typeof res === 'boolean' ? res : (res?.status === true || res?.Status === true || res?.success === true || res?.Success === true);
            
            if (isVerified) {
              triggerHaptic('success');
              const newToken = res?.token ?? res?.Token ?? res?.data?.token ?? res?.Data?.Token ?? res?.result?.token ?? res?.Result?.Token;
              if (newToken) {
                saveToken(newToken);
              }
              saveCurrentDeviceSessionIds(extractDeviceSessionIdsFromPayload(res));
              const userDetails = res?.data ?? res?.Data ?? res?.result ?? res?.Result;
              if (userDetails && typeof userDetails === 'object' && !('token' in userDetails || 'Token' in userDetails)) {
                const storedDetails = localStorage.getItem('user_details');
                const merged = storedDetails ? { ...JSON.parse(storedDetails), ...userDetails } : userDetails;
                saveUserDetails(merged);
                saveCurrentDeviceSessionIds(extractDeviceSessionIdsFromPayload(merged));
              }
              setSuccess(true);
              setTimeout(() => onSuccess(), 1000);
            } else {
              triggerHaptic('warning');
              setAuthError(typeof res === 'object' && res !== null && 'message' in res ? (res as any).message : 'Invalid authorization code');
              setAuthCode('');
              const newAttempts = attempts + 1;
              setAttempts(newAttempts);
              if (newAttempts >= MAX_ATTEMPTS) {
                setTimeout(() => onFailMax(), 1000);
              }
            }
          } catch (e) {
            triggerHaptic('warning');
            setAuthError('Verification failed (Network/System Error)');
            setAuthCode('');
            const newAttempts = attempts + 1;
            setAttempts(newAttempts);
            if (newAttempts >= MAX_ATTEMPTS) {
              setTimeout(() => onFailMax(), 1000);
            }
          } finally {
            setAuthLoading(false);
          }
        }
      }
    }
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-zinc-950 relative w-full overflow-hidden items-center px-6 pt-5 pb-5">
      <div className={`w-full h-full max-w-sm flex flex-col items-center`}>
        {/* Top Header */}
        <div className="flex flex-col items-center w-full">
          <div className="relative mb-4 flex items-center justify-center">
            {/* Soft ambient glow halo */}
            <motion.div
              aria-hidden="true"
              animate={{ scale: [0.92, 1.16, 0.92], opacity: [0.32, 0.72, 0.32] }}
              transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
              className={`pointer-events-none absolute -inset-3 rounded-full blur-md ${
                success
                  ? 'bg-emerald-400/50 dark:bg-emerald-500/40'
                  : authError
                  ? 'bg-red-400/50 dark:bg-red-500/40'
                  : 'bg-emerald-400/35 dark:bg-emerald-400/30'
              }`}
            />
            {/* Secondary outward ripple ring */}
            <motion.div
              aria-hidden="true"
              animate={{ scale: [0.98, 1.2, 0.98], opacity: [0.55, 0, 0.55] }}
              transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
              className={`pointer-events-none absolute -inset-1.5 rounded-full border-2 ${
                success
                  ? 'border-emerald-400/60'
                  : authError
                  ? 'border-red-400/60'
                  : 'border-emerald-400/45 dark:border-emerald-300/40'
              }`}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.88 }}
              animate={{ opacity: 1, scale: [1, 1.05, 1] }}
              transition={{
                opacity: { duration: 0.35, ease: 'easeOut' },
                scale: { duration: 2.8, repeat: Infinity, ease: 'easeInOut' },
              }}
              className="relative"
            >
              <div
                className={`w-32 h-32 rounded-full overflow-hidden flex items-center justify-center border-2 transition-colors ${
                  success
                    ? 'border-emerald-500 bg-emerald-600 shadow-[0_0_24px_rgba(16,185,129,0.45)]'
                    : authError
                    ? 'border-red-500 bg-red-600 shadow-[0_0_24px_rgba(239,68,68,0.45)]'
                    : 'border-zinc-900 dark:border-zinc-200 bg-zinc-900 dark:bg-zinc-800 shadow-[0_0_24px_rgba(16,185,129,0.28)]'
                }`}
              >
                {cachedAvatarDataUrl ? (
                  <img
                    src={cachedAvatarDataUrl}
                    alt={userName || 'User'}
                    className="w-full h-full object-cover"
                  />
                ) : userAvatar ? (
                  <AuthImage
                    src={userAvatar}
                    priority={FilePriority.CRITICAL}
                    alt={userName || 'User'}
                    className="w-full h-full object-cover"
                    fallback={
                      <span className="text-4xl font-black uppercase text-white select-none">
                        {(userName || 'U').charAt(0)}
                      </span>
                    }
                  />
                ) : (
                  <span className="text-4xl font-black uppercase text-white select-none">
                    {(userName || 'U').charAt(0)}
                  </span>
                )}
              </div>
              <div
                className={`absolute bottom-0 right-0 w-9 h-9 rounded-full border-2 border-white dark:border-zinc-950 flex items-center justify-center shadow-sm transition-colors ${
                  success
                    ? 'bg-emerald-600 text-white'
                    : authError
                    ? 'bg-red-600 text-white'
                    : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                }`}
              >
                {success ? <CheckCircle size={17} /> : <KeyRound size={16} />}
              </div>
            </motion.div>
          </div>
          
          <h2 className="text-2xl font-black text-zinc-900 dark:text-zinc-100 mb-1.5 whitespace-pre-wrap text-center">
            {`Welcome back,\n${userName}`}
          </h2>
          
          <p className="text-zinc-500 dark:text-zinc-400 text-sm mb-3 text-center leading-relaxed">
            Please enter the 6-digit authorization code to access your dashboard.
          </p>
          <div className="h-6 flex items-center justify-center mb-2">
             {success ? (
               <p className="text-emerald-600 dark:text-emerald-400 text-sm font-bold tracking-wide flex items-center gap-1">
                 <CheckCircle size={16} /> Verified successfully!
               </p>
             ) : authError ? (
               <p className="text-red-500 dark:text-red-400 text-sm font-bold tracking-wide flex items-center gap-1">
                 <ShieldAlert size={16} /> {authError}
                 {attempts > 0 && attempts < MAX_ATTEMPTS && (
                   <span className="ml-1 opacity-80 font-medium">({MAX_ATTEMPTS - attempts} left)</span>
                 )}
               </p>
             ) : authLoading ? (
               <p className="text-zinc-500 dark:text-zinc-400 text-sm font-bold italic flex items-center gap-2">
                  <LoaderCircle size={14} className="animate-spin" /> Verifying...
               </p>
             ) : attempts > 0 ? (
               <p className="text-zinc-500 dark:text-zinc-400 text-sm font-medium tracking-wide">
                 {MAX_ATTEMPTS - attempts} attempts remaining
               </p>
             ) : null}
          </div>
        </div>

        <div className="flex-1 w-full relative"></div>

        {/* Input & Keypad grouped at the bottom */}
        <div className="flex flex-col items-center w-full">
          <div className="flex gap-2 mb-[10px] -mt-[10px]">
            {[...Array(6)].map((_, index) => (
              <div 
                key={index} 
                className={`w-12 h-14 border-2 rounded-xl flex items-center justify-center text-2xl font-black transition-colors
                  ${success ? 'border-emerald-500 text-emerald-600 bg-emerald-50 dark:bg-emerald-950 dark:text-emerald-400' : 
                    authCode.length === index ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100' : 
                    authCode.length > index ? 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100' : 'border-zinc-100 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/50 text-zinc-300 dark:text-zinc-600'}
                  ${authError ? 'border-red-500 text-red-600 bg-red-50 dark:bg-red-950 dark:text-red-400' : ''}`}
              >
                {authCode[index] ? '•' : ''}
              </div>
            ))}
          </div>
          
          {/* Keypad with 10px top margin */}
          <div className="grid grid-cols-3 gap-3 w-full px-4 max-w-[280px] mx-auto mt-[10px]">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num => (
              <button 
                key={num} 
                onClick={() => handleKeypad(num.toString())} 
                className="h-16 w-16 mx-auto rounded-full border border-black dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-850 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 active:bg-zinc-200 dark:active:bg-zinc-600 flex items-center justify-center text-2xl font-bold transition-colors disabled:opacity-50"
                disabled={authLoading || success}
              >
                {num}
              </button>
            ))}
            <div className="h-16 w-16 mx-auto"></div>
            <button 
              onClick={() => handleKeypad('0')} 
              className="h-16 w-16 mx-auto rounded-full border border-black dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-850 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 active:bg-zinc-200 dark:active:bg-zinc-600 flex items-center justify-center text-2xl font-bold transition-colors disabled:opacity-50"
              disabled={authLoading || success}
            >
              0
            </button>
            <button 
              onClick={() => handleKeypad('backspace')} 
              className="h-16 w-16 mx-auto rounded-full flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 active:bg-zinc-100 dark:active:bg-zinc-700 transition-colors disabled:opacity-50"
              disabled={authLoading || success}
            >
              <Delete size={24} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

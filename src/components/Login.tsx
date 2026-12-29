import { useState, useEffect } from 'react';
import { Eye, EyeOff, User, Lock, LogIn, LoaderCircle, Fingerprint } from 'lucide-react';
import ShieldHLogo from './ShieldHLogo';
import { loginUser, saveToken, saveLastTokenRefreshTime, saveUserDetails, getAppNamesIdList, saveAppNamesList } from '../utils/api';
import { extractDeviceSessionIdsFromPayload, saveCurrentDeviceSessionIds } from '../utils/deviceInfo';
import {
  isBiometricAvailable,
  isBiometricDisabled,
  registerBiometric,
  authenticateBiometric,
  getBiometricStoredToken,
  saveBiometricSnapshot,
} from '../utils/biometrics';
import { triggerHaptic } from '../utils/haptics';

export default function Login({
  onLogin,
  onBiometricLogin,
  skipAutoBiometric = false,
}: {
  onLogin: () => void;
  onBiometricLogin?: () => void | Promise<void>;
  skipAutoBiometric?: boolean;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [hasStoredBiometric, setHasStoredBiometric] = useState(false);

  useEffect(() => {
    isBiometricAvailable().then((available) => {
      setBiometricAvailable(available);
      const token = getBiometricStoredToken();
      if (token) {
        setHasStoredBiometric(true);
        if (skipAutoBiometric) return;

        setError('');
        setIsLoading(true);
        authenticateBiometric()
          .then(async (success) => {
            if (success && token) {
              if (onBiometricLogin) {
                await onBiometricLogin();
              } else {
                saveToken(token);
                try {
                  const appNamesData = await getAppNamesIdList();
                  if (appNamesData) {
                    saveAppNamesList(appNamesData);
                  }
                } catch (e) {
                  console.error('Failed to fetch app names id list');
                }
                onLogin();
              }
            } else {
              setError('Fingerprint verification cancelled or failed.');
              setIsLoading(false);
            }
          })
          .catch(() => {
            setError('Fingerprint verification error.');
            setIsLoading(false);
          });
      }
    });
  }, [skipAutoBiometric, onBiometricLogin, onLogin]);

  const handleBiometricLoginClick = async () => {
    setError('');
    setIsLoading(true);
    triggerHaptic('medium');
    try {
      const success = await authenticateBiometric();
      if (success) {
        const t = getBiometricStoredToken();
        if (t) {
          triggerHaptic('success');
          if (onBiometricLogin) {
            await onBiometricLogin();
          } else {
            saveToken(t);
            try {
              const appNamesData = await getAppNamesIdList();
              if (appNamesData) {
                saveAppNamesList(appNamesData);
              }
            } catch (e) {
              console.error('Failed to fetch app names id list');
            }
            onLogin();
          }
          return;
        } else {
          triggerHaptic('warning');
          setError('No stored token found for fingerprint.');
        }
      } else {
        triggerHaptic('warning');
        setError('Fingerprint verification failed.');
      }
    } catch (e) {
      triggerHaptic('warning');
      setError('Fingerprint verification error.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogin = async () => {
    setIsSubmitted(true);
    setError('');
    if (username && password) {
      triggerHaptic('medium');
      setIsLoading(true);
      try {
        const response = await loginUser(username, password);
        const status = response?.status ?? response?.Status;
        const token = response?.token ?? response?.Token ?? response?.data?.token ?? response?.Data?.Token;
        const hasDataProp = Boolean(response && typeof response === 'object' && ('data' in response || 'Data' in response));
        const rawDataProp = response?.data ?? response?.Data;
        const dataIsNullWithoutToken = hasDataProp && (rawDataProp === null || rawDataProp === undefined) && !token;
        if (status && token && !dataIsNullWithoutToken) {
          triggerHaptic('success');
          saveToken(token);
          saveLastTokenRefreshTime();
          const rawDetails = response?.data ?? response?.Data ?? response?.result ?? response?.Result;
          const userDetails =
            rawDetails && typeof rawDetails === 'object'
              ? { ...rawDetails }
              : { userName: username };
          const userImg =
            response?.imageUrl ??
            response?.ImageUrl ??
            response?.profileImageUrl ??
            response?.ProfileImageUrl ??
            response?.profileImage ??
            response?.ProfileImage ??
            response?.avatarUrl ??
            response?.AvatarUrl ??
            userDetails.imageUrl ??
            userDetails.ImageUrl ??
            userDetails.profileImageUrl ??
            userDetails.ProfileImageUrl ??
            userDetails.profileImage ??
            userDetails.ProfileImage ??
            userDetails.avatarUrl ??
            userDetails.AvatarUrl;
          if (userImg) {
            userDetails.imageUrl = userImg;
            userDetails.ImageUrl = userImg;
            userDetails.profileImageUrl = userImg;
            userDetails.ProfileImageUrl = userImg;
          }
          if (!userDetails.userName && !userDetails.UserName) {
            userDetails.userName = username;
          }
          saveUserDetails(userDetails);
          saveCurrentDeviceSessionIds(extractDeviceSessionIdsFromPayload(response));
          saveCurrentDeviceSessionIds(extractDeviceSessionIdsFromPayload(userDetails));

          // Fetch App names immediately after login
          try {
            const appNamesData = await getAppNamesIdList();
            if (appNamesData) {
              saveAppNamesList(appNamesData);
            }
          } catch (e) {
            console.error('Failed to fetch app names id list');
          }

          if (biometricAvailable && !isBiometricDisabled()) {
            const success = await registerBiometric(username);
            if (success) {
              await saveBiometricSnapshot(token, userDetails);
            }
          }

          onLogin();
        } else {
          triggerHaptic('warning');
          setError(response.message || 'Login failed');
        }
      } catch (err) {
        triggerHaptic('warning');
        setError('An error occurred during login');
      } finally {
        setIsLoading(false);
      }
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-zinc-50 dark:bg-zinc-950 justify-center px-6">
      <div className="flex flex-col gap-6 w-full max-w-sm mx-auto">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-8 shadow-2xl rounded-xl">
          <h1 className="text-2xl tracking-tight text-zinc-900 dark:text-zinc-100 text-center mb-8 select-none flex justify-center items-center gap-3">
            <div className="p-1.5 bg-black rounded-xl border border-zinc-700 shadow-md flex-shrink-0 flex items-center justify-center">
              <ShieldHLogo size={24} />
            </div>
            <span className="font-black tracking-tight text-zinc-900 dark:text-white">
              Home Security
            </span>
          </h1>
          <h2 className="text-xl font-bold mb-6 text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <LogIn size={24} className="text-zinc-500 dark:text-zinc-400" /> Sign in
          </h2>
          <form
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              handleLogin();
            }}
            className="space-y-7"
          >
            {/* Username Input */}
            <div className="flex flex-col gap-1.5 w-full">
              <label className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5 peer-focus:text-black dark:peer-focus:text-white">
                <User
                  size={14}
                  className={`${
                    error || (isSubmitted && !username)
                      ? 'text-red-500'
                      : username
                      ? 'text-emerald-500'
                      : 'text-zinc-400'
                  }`}
                />
                Username
              </label>
              <input
                type="text"
                name="signin_username_no_autocomplete"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck="false"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className={`w-full py-2 bg-transparent border-b-2 focus:outline-none text-zinc-900 dark:text-zinc-100 rounded-none ${
                  error || (isSubmitted && !username)
                    ? 'border-red-500'
                    : username
                    ? 'border-emerald-500'
                    : 'border-zinc-300 dark:border-zinc-700'
                }`}
              />
            </div>

            {/* Password Input */}
            <div className="flex flex-col gap-1.5 w-full">
              <label className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5 peer-focus:text-black dark:peer-focus:text-white">
                <Lock
                  size={14}
                  className={`${
                    error || (isSubmitted && !password)
                      ? 'text-red-500'
                      : password
                      ? 'text-emerald-500'
                      : 'text-zinc-400'
                  }`}
                />
                Password
              </label>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="signin_password_no_autocomplete"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck="false"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`w-full py-2 pr-8 bg-transparent border-b-2 focus:outline-none text-zinc-900 dark:text-zinc-100 rounded-none ${
                    error || (isSubmitted && !password)
                      ? 'border-red-500'
                      : password
                      ? 'border-emerald-500'
                      : 'border-zinc-300 dark:border-zinc-700'
                  }`}
                />
                <div
                  className="absolute right-0 cursor-pointer text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 z-10 transition-colors"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </div>
              </div>
            </div>

            <div className="flex gap-2 mt-4">
              <button
                type="submit"
                disabled={isLoading}
                className={`flex items-center justify-center gap-2 bg-transparent text-zinc-900 dark:text-zinc-100 py-3 font-bold text-sm tracking-widest border-2 border-zinc-900 dark:border-zinc-100 rounded-md disabled:opacity-50 disabled:cursor-not-allowed ${
                  hasStoredBiometric ? 'w-[80%]' : 'w-full'
                }`}
              >
                {isLoading ? (
                  <LoaderCircle size={18} className="animate-spin" />
                ) : (
                  <LogIn size={18} strokeWidth={2.5} />
                )}
                {isLoading ? 'SIGNING IN...' : 'Sign in'}
              </button>

              {hasStoredBiometric && (
                <button
                  type="button"
                  onClick={handleBiometricLoginClick}
                  disabled={isLoading}
                  title="Login with Fingerprint"
                  className="w-[20%] flex items-center justify-center bg-zinc-900 dark:bg-zinc-100 text-zinc-100 dark:text-zinc-900 py-3 border-2 border-zinc-900 dark:border-zinc-100 rounded-md hover:bg-zinc-700 dark:hover:bg-zinc-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Fingerprint size={24} />
                </button>
              )}
            </div>

            {error && (
              <p className="text-red-500 text-xs text-center font-bold tracking-wide">{error}</p>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}

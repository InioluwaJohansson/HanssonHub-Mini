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

  const hasUsernameError = isSubmitted && !username;
  const hasPasswordError = isSubmitted && !password;
  const showFieldError = Boolean(error);

  return (
    <div className="flex h-full w-full flex-col bg-[#f8f9fb] dark:bg-[#0c0d10] justify-center px-5 py-8 overflow-y-auto">
      <div className="w-full max-w-[360px] mx-auto flex flex-col">
        {/* Card Container */}
        <div className="bg-[#ffffff] dark:bg-[#14151a] border border-zinc-200/90 dark:border-white/10 rounded-3xl p-6 sm:p-7 shadow-[0_18px_48px_-18px_rgba(15,23,42,0.16)] dark:shadow-[0_24px_60px_-20px_rgba(0,0,0,0.7)]">
          {/* Brand Header inside card */}
          <div className="flex flex-col items-center text-center mb-6 select-none">
            <div className="flex items-center justify-center gap-3 mb-4">
              <div className="w-11 h-11 rounded-2xl bg-[#111318] dark:bg-[#1f222a] border border-black/10 dark:border-white/12 shadow-lg flex items-center justify-center shrink-0">
                <ShieldHLogo size={24} />
              </div>
              <span className="text-[20px] font-bold tracking-tight text-zinc-950 dark:text-white leading-none">
                Home Security
              </span>
            </div>
            <h1 className="text-[22px] font-bold tracking-tight text-zinc-950 dark:text-white leading-tight">
              Sign in
            </h1>
            <p className="text-[13.5px] text-zinc-500 dark:text-zinc-400 mt-1 leading-snug">
              Access your Home Security account
            </p>
          </div>

          <form
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              handleLogin();
            }}
            className="flex flex-col gap-5"
          >
            {/* Username Field */}
            <div className="flex flex-col gap-2 w-full">
              <label
                htmlFor="login-username"
                className={`text-[13px] font-semibold tracking-tight transition-colors ${
                  showFieldError || hasUsernameError
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-zinc-800 dark:text-zinc-200'
                }`}
              >
                Username
              </label>
              <div
                className={`group flex items-center h-12 rounded-xl px-3.5 bg-[#f3f4f7] dark:bg-[#1c1e26] border transition-all duration-150 ${
                  showFieldError || hasUsernameError
                    ? 'border-rose-500/80 dark:border-rose-500/70 focus-within:ring-2 focus-within:ring-rose-500/20'
                    : 'border-zinc-200/80 dark:border-white/10 focus-within:border-zinc-900 dark:focus-within:border-zinc-300 focus-within:ring-2 focus-within:ring-zinc-900/10 dark:focus-within:ring-white/15'
                }`}
              >
                <User
                  size={17}
                  strokeWidth={2}
                  className={`shrink-0 mr-2.5 transition-colors ${
                    showFieldError || hasUsernameError
                      ? 'text-rose-500'
                      : username
                      ? 'text-zinc-900 dark:text-zinc-100'
                      : 'text-zinc-400 dark:text-zinc-500 group-focus-within:text-zinc-700 dark:group-focus-within:text-zinc-300'
                  }`}
                />
                <input
                  id="login-username"
                  type="text"
                  name="signin_username_no_autocomplete"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck="false"
                  placeholder="Enter your username"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (error) setError('');
                  }}
                  className="seamless-input w-full h-full bg-transparent border-0 p-0 text-[15px] font-medium text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
                />
              </div>
              {hasUsernameError && (
                <p className="text-[12px] font-medium text-rose-600 dark:text-rose-400 leading-none">
                  Username is required
                </p>
              )}
            </div>

            {/* Password Field */}
            <div className="flex flex-col gap-2 w-full">
              <label
                htmlFor="login-password"
                className={`text-[13px] font-semibold tracking-tight transition-colors ${
                  showFieldError || hasPasswordError
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-zinc-800 dark:text-zinc-200'
                }`}
              >
                Password
              </label>
              <div
                className={`group flex items-center h-12 rounded-xl pl-3.5 pr-1 bg-[#f3f4f7] dark:bg-[#1c1e26] border transition-all duration-150 ${
                  showFieldError || hasPasswordError
                    ? 'border-rose-500/80 dark:border-rose-500/70 focus-within:ring-2 focus-within:ring-rose-500/20'
                    : 'border-zinc-200/80 dark:border-white/10 focus-within:border-zinc-900 dark:focus-within:border-zinc-300 focus-within:ring-2 focus-within:ring-zinc-900/10 dark:focus-within:ring-white/15'
                }`}
              >
                <Lock
                  size={17}
                  strokeWidth={2}
                  className={`shrink-0 mr-2.5 transition-colors ${
                    showFieldError || hasPasswordError
                      ? 'text-rose-500'
                      : password
                      ? 'text-zinc-900 dark:text-zinc-100'
                      : 'text-zinc-400 dark:text-zinc-500 group-focus-within:text-zinc-700 dark:group-focus-within:text-zinc-300'
                  }`}
                />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  name="signin_password_no_autocomplete"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck="false"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError('');
                  }}
                  className="seamless-input w-full h-full bg-transparent border-0 p-0 text-[15px] font-medium text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="w-10 h-10 shrink-0 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              {hasPasswordError && (
                <p className="text-[12px] font-medium text-rose-600 dark:text-rose-400 leading-none">
                  Password is required
                </p>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200/80 dark:border-rose-500/30 px-3.5 py-2.5"
              >
                <p className="text-[12.5px] font-medium text-rose-700 dark:text-rose-300 text-center leading-snug">
                  {error}
                </p>
              </div>
            )}

            {/* Primary Actions */}
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={isLoading}
                className="flex-1 h-12 rounded-xl bg-zinc-950 hover:bg-zinc-800 active:scale-[0.985] dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 font-semibold text-[15px] tracking-[-0.01em] shadow-[0_8px_20px_-6px_rgba(0,0,0,0.35)] dark:shadow-[0_8px_20px_-6px_rgba(255,255,255,0.2)] flex items-center justify-center gap-2 transition-all duration-150 disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
              >
                {isLoading ? (
                  <LoaderCircle size={18} className="animate-spin" />
                ) : (
                  <LogIn size={17} strokeWidth={2.2} />
                )}
                <span>{isLoading ? 'Signing in...' : 'Sign in'}</span>
              </button>

              {hasStoredBiometric && (
                <button
                  type="button"
                  onClick={handleBiometricLoginClick}
                  disabled={isLoading}
                  title="Sign in with fingerprint"
                  aria-label="Sign in with fingerprint"
                  className="w-12 h-12 shrink-0 rounded-xl bg-[#f3f4f7] hover:bg-zinc-200/80 dark:bg-[#1c1e26] dark:hover:bg-[#252833] border border-zinc-200/90 dark:border-white/12 text-zinc-900 dark:text-zinc-100 flex items-center justify-center active:scale-[0.96] transition-all duration-150 disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Fingerprint size={21} strokeWidth={2} />
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

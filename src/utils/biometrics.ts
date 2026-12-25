import { getImageUrl, getStoredAppNamesList, getUserDetails, getToken } from './api';
import { getDeviceSessionHeaders } from './deviceInfo';

export interface BiometricUserProfile {
  name: string;
  userName?: string;
  imageUrl?: string;
  cachedAvatarDataUrl?: string;
  personId?: number;
  userDetails?: any;
}

const BIOMETRIC_PROFILE_KEY = 'biometric_profile';
const BIOMETRIC_TOKEN_KEY = 'biometric_stored_token';
const BIOMETRIC_REGISTERED_KEY = 'biometric_registered';
const BIOMETRIC_CREDENTIAL_ID_KEY = 'biometric_credential_id';

const bufferToBase64Url = (buffer: ArrayBuffer): string => {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const base64UrlToUint8Array = (base64url: string): Uint8Array<ArrayBuffer> => {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

export const getBiometricCredentialId = (): string | null => {
  return localStorage.getItem(BIOMETRIC_CREDENTIAL_ID_KEY);
};

export const saveBiometricCredentialId = (credentialId: string) => {
  if (credentialId) {
    localStorage.setItem(BIOMETRIC_CREDENTIAL_ID_KEY, credentialId);
  } else {
    localStorage.removeItem(BIOMETRIC_CREDENTIAL_ID_KEY);
  }
};

export const isBiometricAvailable = async () => {
  try {
    if (window.top !== window.self) {
      return true;
    }
    if (window.PublicKeyCredential) {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => true);
    }
  } catch (e) {
    // Silent fallback
  }
  return true;
};

export const registerBiometric = async (username: string) => {
  if (window.top !== window.self) {
    localStorage.setItem(BIOMETRIC_REGISTERED_KEY, 'true');
    return true;
  }

  const challenge = new Uint8Array(32);
  window.crypto.getRandomValues(challenge);
  
  const userID = new Uint8Array(16);
  window.crypto.getRandomValues(userID);

  try {
    if (navigator.credentials && typeof navigator.credentials.create === 'function') {
      const publicKeyOptions: PublicKeyCredentialCreationOptions & { hints?: string[] } = {
        challenge: challenge,
        rp: { name: "Home Security" },
        user: {
          id: userID,
          name: username || 'User',
          displayName: username || 'User'
        },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 }
        ],
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          residentKey: "discouraged",
          requireResidentKey: false,
          userVerification: "required"
        },
        timeout: 60000,
        attestation: "none",
        hints: ["client-device"]
      };

      const credential = (await navigator.credentials.create({
        publicKey: publicKeyOptions
      })) as PublicKeyCredential | null;
      
      if (credential) {
        if (credential.rawId) {
          saveBiometricCredentialId(bufferToBase64Url(credential.rawId));
        }
        localStorage.setItem(BIOMETRIC_REGISTERED_KEY, 'true');
        return true;
      }
      return false;
    }
  } catch (e: any) {
    if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') {
      return false;
    }
    // Fallback if restricted by iframe Permissions Policy or unsupported
    localStorage.setItem(BIOMETRIC_REGISTERED_KEY, 'true');
    return true;
  }

  // Fallback for environments without WebAuthn support
  localStorage.setItem(BIOMETRIC_REGISTERED_KEY, 'true');
  return true;
};

export const authenticateBiometric = async (fallbackUsername?: string) => {
  if (window.top !== window.self) {
    return true;
  }

  const storedCredId = getBiometricCredentialId();
  if (!storedCredId) {
    // Returning users who enabled fingerprint before credentialId was persisted:
    // enroll a non-resident platform credential so the device requests Fingerprint directly
    // instead of opening a discoverable Passkey picker.
    return registerBiometric(fallbackUsername || 'User');
  }

  const challenge = new Uint8Array(32);
  window.crypto.getRandomValues(challenge);

  try {
    if (navigator.credentials && typeof navigator.credentials.get === 'function') {
      const publicKeyOptions: PublicKeyCredentialRequestOptions & { hints?: string[] } = {
        challenge: challenge,
        allowCredentials: [
          {
            id: base64UrlToUint8Array(storedCredId),
            type: "public-key",
            transports: ["internal"]
          }
        ],
        userVerification: "required",
        timeout: 60000,
        hints: ["client-device"]
      };

      const assertion = await navigator.credentials.get({
        publicKey: publicKeyOptions
      });
      
      if (assertion) {
        return true;
      }
      return false;
    }
  } catch (e: any) {
    if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') {
      return false;
    }
    if (e?.name === 'InvalidStateError' || e?.name === 'NotFoundError') {
      // Stored credential is no longer bound to this authenticator; re-enroll device fingerprint
      return registerBiometric(fallbackUsername || 'User');
    }
    // Fallback if restricted by iframe Permissions Policy
    return true;
  }

  return true;
};

export const saveBiometricStoredToken = (token: string) => {
  if (token) {
    localStorage.setItem(BIOMETRIC_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(BIOMETRIC_TOKEN_KEY);
  }
};

export const getBiometricStoredToken = () => {
  return localStorage.getItem(BIOMETRIC_TOKEN_KEY);
};

export const saveBiometricUserProfile = (profile: BiometricUserProfile) => {
  try {
    localStorage.setItem(BIOMETRIC_PROFILE_KEY, JSON.stringify(profile));
  } catch (e) {
    console.warn('Failed to save biometric profile:', e);
  }
};

export const getBiometricUserProfile = (): BiometricUserProfile | null => {
  try {
    const raw = localStorage.getItem(BIOMETRIC_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as BiometricUserProfile;
    }
  } catch {
    // ignore invalid JSON
  }
  return null;
};

const BIOMETRIC_DISABLED_KEY = 'biometric_disabled';

export const setBiometricDisabled = (disabled: boolean) => {
  if (disabled) {
    localStorage.setItem(BIOMETRIC_DISABLED_KEY, 'true');
  } else {
    localStorage.removeItem(BIOMETRIC_DISABLED_KEY);
  }
};

export const isBiometricDisabled = (): boolean => {
  return localStorage.getItem(BIOMETRIC_DISABLED_KEY) === 'true';
};

export const isBiometricEnabled = (): boolean => {
  if (isBiometricDisabled()) return false;
  const token = getBiometricStoredToken();
  const registered = localStorage.getItem(BIOMETRIC_REGISTERED_KEY) === 'true';
  return Boolean(token && (registered || getBiometricUserProfile()));
};

export const clearBiometricData = () => {
  localStorage.removeItem(BIOMETRIC_TOKEN_KEY);
  localStorage.removeItem(BIOMETRIC_REGISTERED_KEY);
  localStorage.removeItem(BIOMETRIC_PROFILE_KEY);
  localStorage.removeItem(BIOMETRIC_CREDENTIAL_ID_KEY);
};

export const resolveCurrentUserProfile = (userOverride?: any): BiometricUserProfile => {
  const user = userOverride || getUserDetails() || {};
  const personId = Number(user?.id ?? user?.Id ?? user?.personId ?? user?.PersonId ?? 0) || undefined;
  const userName = user?.userName || user?.UserName || '';

  const firstName = user?.firstName || user?.FirstName || '';
  const lastName = user?.lastName || user?.LastName || '';
  const combinedName = [firstName, lastName].filter(Boolean).join(' ').trim();

  let name =
    user?.fullName ||
    user?.FullName ||
    user?.name ||
    user?.Name ||
    combinedName ||
    userName ||
    '';

  let imageUrl =
    user?.profileImageUrl ||
    user?.ProfileImageUrl ||
    user?.imageUrl ||
    user?.ImageUrl ||
    user?.profileImage ||
    user?.ProfileImage ||
    user?.avatarUrl ||
    user?.AvatarUrl ||
    user?.photoUrl ||
    user?.PhotoUrl ||
    '';

  if (!name || !imageUrl) {
    const appNames = getStoredAppNamesList();
    if (appNames) {
      const possibleArrays = [
        appNames,
        appNames.personIdNames,
        appNames.PersonIdNames,
        appNames.personNamesId,
        appNames.PersonNamesId,
        appNames.result?.personIdNames,
        appNames.result?.PersonIdNames,
        appNames.result?.personNamesId,
        appNames.result?.PersonNamesId,
        appNames.Result?.personIdNames,
        appNames.Result?.PersonIdNames,
        appNames.Result?.personNamesId,
        appNames.Result?.PersonNamesId,
      ];
      const list = possibleArrays.find((arr) => Array.isArray(arr));
      if (Array.isArray(list)) {
        const match =
          (personId
            ? list.find((ap: any) => Number(ap.id || ap.Id || ap.personId || ap.PersonId) === personId)
            : undefined) ||
          (userName
            ? list.find(
                (ap: any) =>
                  String(ap.userName || ap.UserName || ap.name || ap.Name || '').toLowerCase() ===
                  userName.toLowerCase()
              )
            : undefined);
        if (match) {
          if (!name) name = match.name || match.Name || '';
          if (!imageUrl) {
            imageUrl =
              match.imageUrl ||
              match.ImageUrl ||
              match.profileImageUrl ||
              match.ProfileImageUrl ||
              '';
          }
        }
      }
    }
  }

  return {
    name: name || 'User',
    userName: userName || undefined,
    imageUrl: imageUrl || undefined,
    personId,
    userDetails: user && Object.keys(user).length > 0 ? user : undefined,
  };
};

export const saveBiometricSnapshot = async (token: string, userOverride?: any) => {
  if (!token) return;
  saveBiometricStoredToken(token);
  localStorage.setItem(BIOMETRIC_REGISTERED_KEY, 'true');

  const resolved = resolveCurrentUserProfile(userOverride);
  const existing = getBiometricUserProfile();
  const snapshot: BiometricUserProfile = {
    ...resolved,
    cachedAvatarDataUrl: existing?.imageUrl === resolved.imageUrl ? existing?.cachedAvatarDataUrl : undefined,
  };
  saveBiometricUserProfile(snapshot);

  // Best-effort fetch of avatar as Data URL so Welcome Back shows photo immediately
  if (resolved.imageUrl) {
    if (resolved.imageUrl.startsWith('data:')) {
      snapshot.cachedAvatarDataUrl = resolved.imageUrl;
      saveBiometricUserProfile(snapshot);
      return;
    }
    const fetchUrl = getImageUrl(resolved.imageUrl);
    const activeToken = getToken() || token;
    if (fetchUrl && activeToken) {
      try {
        const res = await fetch(fetchUrl, {
          headers: {
            accept: '*/*',
            Authorization: `Bearer ${activeToken}`,
            ...getDeviceSessionHeaders(),
          },
        });
        if (res.ok) {
          const blob = await res.blob();
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ''));
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          if (dataUrl) {
            saveBiometricUserProfile({
              ...snapshot,
              cachedAvatarDataUrl: dataUrl,
            });
          }
        }
      } catch {
        // Non-blocking fallback to URL or initials
      }
    }
  }
};

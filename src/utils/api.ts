import axios from 'axios';
import {
  getDeviceSessionHeaders,
  decodeJwtPayload,
  extractDeviceSessionIdsFromPayload,
  saveCurrentDeviceSessionIds,
} from './deviceInfo';
import { filterViewableEntities } from './accessControl';

const filterResponseEntities = (payload: any) => {
  if (!payload) return payload;
  if (Array.isArray(payload)) {
    return filterViewableEntities(payload);
  }
  if (typeof payload === 'object') {
    if (Array.isArray(payload.data)) {
      return { ...payload, data: filterViewableEntities(payload.data) };
    }
    if (Array.isArray(payload.Data)) {
      return { ...payload, Data: filterViewableEntities(payload.Data) };
    }
    if (Array.isArray(payload.result)) {
      return { ...payload, result: filterViewableEntities(payload.result) };
    }
    if (Array.isArray(payload.Result)) {
      return { ...payload, Result: filterViewableEntities(payload.Result) };
    }
  }
  return payload;
};

export const AUTH_CREDENTIALS_UPDATED_EVENT = 'hansson-auth-updated';
export const AUTH_SESSION_EXPIRED_EVENT = 'hansson-auth-session-expired';

const emitAuthCredentialsUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_CREDENTIALS_UPDATED_EVENT));
  }
};

const emitAuthSessionExpired = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_SESSION_EXPIRED_EVENT));
  }
};

export const getBaseUrl = (): string => {
  return (localStorage.getItem('api_base_url') || 'https://kv5zhpcr-7190.uks1.devtunnels.ms').replace(/\/+$/, '');
};
//https://kv5zhpcr-7190.uks1.devtunnels.ms
//https://q9l0xpmb-7190.uks1.devtunnels.ms/
export const saveBaseUrl = (url: string) => {
  const cleanUrl = url.trim().replace(/\/+$/, '');
  localStorage.setItem('api_base_url', cleanUrl);
  emitAuthCredentialsUpdated();
};

export const TOKEN_REFRESH_INTERVAL_MS = 14 * 24 * 60 * 60 * 1000; // 2 weeks
const LAST_TOKEN_REFRESH_KEY = 'last_token_refresh_at';

export const getLastTokenRefreshTime = (): number => {
  const raw = localStorage.getItem(LAST_TOKEN_REFRESH_KEY);
  const parsed = raw ? Number(raw) : 0;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

export const saveLastTokenRefreshTime = (timestamp: number = Date.now()) => {
  localStorage.setItem(LAST_TOKEN_REFRESH_KEY, String(timestamp));
};

export const clearLastTokenRefreshTime = () => {
  localStorage.removeItem(LAST_TOKEN_REFRESH_KEY);
};

export const isTokenRefreshDue = (intervalMs: number = TOKEN_REFRESH_INTERVAL_MS): boolean => {
  const last = getLastTokenRefreshTime();
  if (!last) return true;
  return Date.now() - last >= intervalMs;
};

export const saveToken = (token: string) => {
  localStorage.setItem('auth_token', token);
  const claims = decodeJwtPayload(token);
  if (claims) {
    saveCurrentDeviceSessionIds(extractDeviceSessionIdsFromPayload(claims));
  }
  emitAuthCredentialsUpdated();
};


export const getToken = () => {
  const theme = localStorage.getItem('app_theme');
  if (theme === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
  return localStorage.getItem('auth_token');
};

export const saveUserDetails = (details: any) => {
  localStorage.setItem('user_details', JSON.stringify(details));
};

export const getUserDetails = () => {
  const details = localStorage.getItem('user_details');
  return details ? JSON.parse(details) : null;
};

export const getAppNamesIdList = async () => {
  const response = await api.post('/Dashboard/GetAppNamesIdList');
  return response.data;
};

export const saveAppNamesList = (data: any) => {
  if (data && typeof data === 'object') {
    if ('data' in data && data.data) {
      localStorage.setItem('app_names_list', JSON.stringify(data.data));
      return;
    }
    if ('Data' in data && data.Data) {
      localStorage.setItem('app_names_list', JSON.stringify(data.Data));
      return;
    }
    if ('result' in data && data.result) {
      localStorage.setItem('app_names_list', JSON.stringify(data.result));
      return;
    }
    if ('Result' in data && data.Result) {
      localStorage.setItem('app_names_list', JSON.stringify(data.Result));
      return;
    }
  }
  localStorage.setItem('app_names_list', JSON.stringify(data));
};

export const getStoredAppNamesList = () => {
  const data = localStorage.getItem('app_names_list');
  if (!data) return null;
  try {
    const parsed = JSON.parse(data);
    if (parsed && typeof parsed === 'object') {
      if ('data' in parsed && parsed.data) {
        return parsed.data;
      }
      if ('Data' in parsed && parsed.Data) {
        return parsed.Data;
      }
      if ('result' in parsed && parsed.result) {
        return parsed.result;
      }
      if ('Result' in parsed && parsed.Result) {
        return parsed.Result;
      }
    }
    return parsed;
  } catch (e) {
    return null;
  }
};

let serverTimeOffsetMs = 0;

export const updateServerTimeFromHeader = (headerDateStr?: string) => {
  if (!headerDateStr) return;
  const serverTime = new Date(headerDateStr).getTime();
  if (!isNaN(serverTime)) {
    serverTimeOffsetMs = serverTime - Date.now();
  }
};

export const getServerTime = (): Date => {
  return new Date(Date.now() + serverTimeOffsetMs);
};

export const parseServerDate = (dateInput?: string | Date | number): Date => {
  if (!dateInput) return getServerTime();
  if (dateInput instanceof Date) return isNaN(dateInput.getTime()) ? getServerTime() : dateInput;
  if (typeof dateInput === 'number') {
    const ms = dateInput < 10000000000 ? dateInput * 1000 : dateInput;
    const d = new Date(ms);
    return isNaN(d.getTime()) ? getServerTime() : d;
  }

  let str = String(dateInput).trim();
  if (!str || str === 'null' || str === 'undefined') return getServerTime();

  const aspNetMatch = str.match(/\/Date\((-?\d+)(?:[+-]\d{4})?\)\//);
  if (aspNetMatch) {
    const d = new Date(parseInt(aspNetMatch[1], 10));
    return isNaN(d.getTime()) ? getServerTime() : d;
  }

  if (/^\d+$/.test(str)) {
    const num = parseInt(str, 10);
    const ms = num < 10000000000 ? num * 1000 : num;
    const d = new Date(ms);
    return isNaN(d.getTime()) ? getServerTime() : d;
  }

  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(str)) {
    str = str.replace(' ', 'T') + 'Z';
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? getServerTime() : d;
};

export const extractServerMessageData = (res: any) => {
  if (!res) return null;
  const target = res.data || res.result || res.message || res.Data || res.Result || res.Message || res;
  const id = (
    target.id ??
    target.Id ??
    target.messageId ??
    target.MessageId ??
    res.id ??
    res.Id ??
    res.messageId ??
    res.MessageId
  )?.toString();
  const content = target.content ?? target.Content ?? res.content ?? res.Content;
  
  const rawSentAt = target.sentAt || target.SentAt || target.createdAt || target.CreatedAt || 
                    target.sentDate || target.SentDate || target.date || target.Date || 
                    res.sentAt || res.SentAt || res.createdAt || res.CreatedAt || 
                    res._serverHeaderDate || target._serverHeaderDate;
  
  const parsedDate = parseServerDate(rawSentAt);
  const sentAt = parsedDate.toISOString();
  const formattedTime = parsedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const rawReplyId =
    target.replyMessageId ??
    target.ReplyMessageId ??
    target.replyToMessageId ??
    target.ReplyToMessageId ??
    res.replyMessageId ??
    res.ReplyMessageId ??
    res.replyToMessageId ??
    res.ReplyToMessageId;
  const replyMessageId = rawReplyId !== undefined && rawReplyId !== null && Number(rawReplyId) > 0 ? Number(rawReplyId) : undefined;
  const replyToMessageId = replyMessageId;
  const replyTo =
    target.replyTo ||
    target.ReplyTo ||
    target.replyMessage ||
    target.ReplyMessage ||
    target.replyToMessage ||
    target.ReplyToMessage ||
    res.replyTo ||
    res.ReplyTo ||
    res.replyMessage ||
    res.ReplyMessage;
  const attachments = target.attachments || target.Attachments || res.attachments || res.Attachments;
  const type = target.type ?? target.Type ?? res.type ?? res.Type;
  const senderPersonId = target.senderPersonId || target.SenderPersonId || res.senderPersonId || res.SenderPersonId;
  const senderName = target.senderName || target.SenderName || res.senderName || res.SenderName;

  return {
    id,
    content,
    sentAt,
    time: formattedTime,
    replyMessageId,
    replyToMessageId,
    replyTo,
    attachments,
    type,
    senderPersonId,
    senderName,
    raw: target
  };
};

export const api = axios.create({
  get baseURL() {
    return getBaseUrl() + '/Home_Security';
  }
});

api.interceptors.request.use((config) => {
  config.baseURL = getBaseUrl() + '/Home_Security';
  const token = getToken();
  if (token && !config.headers['Authorization']) {
    config.headers['Authorization'] = `Bearer ${token}`;
  }
  const deviceHeaders = getDeviceSessionHeaders();
  for (const [key, value] of Object.entries(deviceHeaders)) {
    if (value) {
      config.headers[key] = value;
    }
  }
  config.headers['accept'] = '*/*';
  return config;
}, (error) => {
  return Promise.reject(error);
});

api.interceptors.response.use(
  (response) => {
    const headers = response.headers as any;
    const dateHeader = headers?.['date'] || (typeof headers?.get === 'function' ? headers.get('date') : undefined);
    if (dateHeader) {
      updateServerTimeFromHeader(dateHeader);
    }
    if (response.data && typeof response.data === 'object' && dateHeader) {
      if (!response.data._serverHeaderDate) {
        response.data._serverHeaderDate = dateHeader;
      }
    }
    return response;
  },
  (error) => {
    const headers = error.response?.headers as any;
    const dateHeader = headers?.['date'] || (typeof headers?.get === 'function' ? headers.get('date') : undefined);
    if (dateHeader) {
      updateServerTimeFromHeader(dateHeader);
    }
    return Promise.reject(error);
  }
);

export const loginUser = async (userName: string, password: string) => {
  const response = await api.get('/User/Login', {
    params: { userName, password },
  });
  return response.data;
};

export const logoutUser = async () => {
  const response = await api.post('/User/Logout', '', {
    headers: {
      accept: '*/*',
    },
  });
  return response.data;
};

export interface LocationCheckResult {
  allowed: boolean;
  message?: string;
}

export const checkLocationAvailability = async (): Promise<LocationCheckResult> => {
  try {
    const response = await api.get('/Country/GetLocation', {
      headers: {
        accept: '*/*',
      },
    });
    const data = response.data;
    if (data && typeof data === 'object') {
      const status = data.status ?? data.Status;
      if (status === false) {
        return {
          allowed: false,
          message:
            data.message ||
            data.Message ||
            'This App is not available in your location!',
        };
      }
    }
    return { allowed: true };
  } catch (err: any) {
    const errData = err?.response?.data;
    if (errData && typeof errData === 'object') {
      const status = errData.status ?? errData.Status;
      if (status === false || err?.response?.status === 403) {
        return {
          allowed: false,
          message:
            errData.message ||
            errData.Message ||
            'This App is not available in your location!',
        };
      }
    }
    return { allowed: true };
  }
};

export interface DeviceSessionDto {
  id: number;
  sessionId: string;
  browserId: string;
  personId: number;
  deviceName?: string | null;
  browserName?: string | null;
  browserVersion?: string | null;
  operatingSystem?: string | null;
  deviceType?: string | null;
  deviceModel?: string | null;
  ipAddress?: string | null;
  countryCode?: string | null;
  createdAt?: string;
  lastSeen?: string;
  revokedAt?: string | null;
  isRevoked: boolean;
  isTrusted: boolean;
}

export const normalizeDeviceSessionDto = (raw: any): DeviceSessionDto | null => {
  if (!raw) return null;

  let current: any = raw;
  if (typeof current === 'string') {
    const trimmed = current.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        current = JSON.parse(trimmed);
      } catch {
        return null;
      }
    } else {
      return null;
    }
  }

  for (let depth = 0; depth < 3; depth++) {
    if (!current || typeof current !== 'object') break;
    const next =
      current.result ??
      current.Result ??
      current.data ??
      current.Data ??
      current.deviceSession ??
      current.DeviceSession ??
      current.value ??
      current.Value;
    if (next && typeof next === 'object') {
      current = next;
    } else {
      break;
    }
  }

  if (!current || typeof current !== 'object') return null;

  const rawSessionId =
    current.sessionId ??
    current.SessionId ??
    current.id ??
    current.Id ??
    current.browserId ??
    current.BrowserId;

  const hasDeviceFields = Boolean(
    current.deviceName ??
      current.DeviceName ??
      current.browserName ??
      current.BrowserName ??
      current.operatingSystem ??
      current.OperatingSystem ??
      current.deviceModel ??
      current.DeviceModel
  );

  if (rawSessionId === undefined || rawSessionId === null || rawSessionId === '') {
    if (!hasDeviceFields) return null;
  }

  const sessionId = String(rawSessionId ?? `session-${Date.now()}`);

  return {
    id: Number(current.id ?? current.Id ?? 0),
    sessionId,
    browserId: String(current.browserId ?? current.BrowserId ?? ''),
    personId: Number(current.personId ?? current.PersonId ?? 0),
    deviceName: current.deviceName ?? current.DeviceName ?? null,
    browserName: current.browserName ?? current.BrowserName ?? null,
    browserVersion: current.browserVersion ?? current.BrowserVersion ?? null,
    operatingSystem: current.operatingSystem ?? current.OperatingSystem ?? null,
    deviceType: current.deviceType ?? current.DeviceType ?? null,
    deviceModel: current.deviceModel ?? current.DeviceModel ?? null,
    ipAddress: current.ipAddress ?? current.IPAddress ?? current.ipaddress ?? null,
    countryCode: current.countryCode ?? current.CountryCode ?? null,
    createdAt: current.createdAt ?? current.CreatedAt,
    lastSeen: current.lastSeen ?? current.LastSeen,
    revokedAt: current.revokedAt ?? current.RevokedAt ?? null,
    isRevoked: Boolean(current.isRevoked ?? current.IsRevoked ?? false),
    isTrusted: Boolean(current.isTrusted ?? current.IsTrusted ?? false),
  };
};

export const acceptDeviceSession = async (sessionId: string) => {
  const response = await api.post(
    `/DeviceSession/AcceptDeviceSession?sessionId=${encodeURIComponent(sessionId)}`,
    '',
    {
      headers: {
        accept: '*/*',
      },
    }
  );
  return response.data;
};

export const revokeDeviceSession = async (sessionId: string) => {
  const response = await api.put(
    `/DeviceSession/RevokeDeviceSession?sessionId=${encodeURIComponent(sessionId)}`,
    '',
    {
      headers: {
        accept: '*/*',
      },
    }
  );
  return response.data;
};

export const verifyAuthCode = async (authCode: string, authTokenOverride?: string) => {
  const response = await api.post(
    `/User/VerifyAuthCode?authCode=${encodeURIComponent(authCode)}`,
    undefined,
    authTokenOverride
      ? { headers: { Authorization: `Bearer ${authTokenOverride}` } }
      : undefined
  );
  return response.data;
};

export const refreshToken = async () => {
  const response = await api.post('/User/RefreshToken');
  return response.data;
};

export const getAllLogs = async (page: number = 1, pageSize: number = 50) => {
  const response = await api.post('/Log/GetAllLogs', null, {
    params: { page, pageSize }
  });
  return response.data;
};

export const getAllLogsByDate = async (startDate: string, endDate: string, page: number = 1, pageSize: number = 50) => {
  const response = await api.post('/Log/GetAllLogsByDate', null, {
    params: { startDate, endDate, page, pageSize }
  });
  return response.data;
};

export const getAllDoorsByDoorType = async (doorType: number = 3) => {
  const response = await api.post('/Door/GetAllDoorsByDoorType', null, {
    params: { doorType }
  });
  return filterResponseEntities(response.data);
};

export const getAllDoors = async () => {
  const response = await api.post('/Door/GetAllDoors');
  return filterResponseEntities(response.data);
};

export const unlockDoor = async (id: number | string) => {
  const response = await api.put(`/Door/UnlockDoor?id=${id}`);
  return response.data;
};

export const lockDoor = async (id: number | string) => {
  const response = await api.put(`/Door/LockDoor?id=${id}`);
  return response.data;
};

export const updateDoor = async (door: any) => {
  const response = await api.put('/Door/UpdateDoor', door);
  return response.data;
};

export const getAllCameras = async () => {
  const response = await api.post('/Camera/GetAllCameras');
  return filterResponseEntities(response.data);
};

export interface UpdateUserPasswordDto {
  password: string;
  newPassword: string;
  tokenCode: string;
  authorizationCode: string;
}

export interface UpdateUserAuthorizationCodeDto {
  password: string;
  tokenCode: string;
  newAuthorizationCode: string;
}

export const changePassword = async (data: UpdateUserPasswordDto) => {
  const payload: UpdateUserPasswordDto = {
    password: data.password,
    newPassword: data.newPassword,
    tokenCode: data.tokenCode,
    authorizationCode: data.authorizationCode,
  };
  const response = await api.put('/User/ChangePassword', payload, {
    headers: { 'Content-Type': 'application/json' },
  });
  return response.data;
};

export const changeAuthCode = async (data: UpdateUserAuthorizationCodeDto) => {
  const payload: UpdateUserAuthorizationCodeDto = {
    password: data.password,
    tokenCode: data.tokenCode,
    newAuthorizationCode: data.newAuthorizationCode,
  };
  const response = await api.put('/User/ChangeAuthorizationCode', payload, {
    headers: { 'Content-Type': 'application/json' },
  });
  return response.data;
};

export interface UserLoginResponse {
  status?: boolean;
  Status?: boolean;
  message?: string;
  Message?: string;
  token?: string;
  Token?: string;
  data?: any;
  Data?: any;
  result?: any;
  Result?: any;
  [key: string]: any;
}

export interface RefreshLoginTokenResult {
  ok: boolean;
  expired: boolean;
  token?: string;
  userDetails?: any;
  message?: string;
  response?: UserLoginResponse;
}

export const extractUserLoginResponseData = (res: any) => {
  if (typeof res === 'string') {
    const trimmed = res.trim();
    return {
      status: trimmed.length > 0 ? true : false,
      token: trimmed.length > 0 ? trimmed : undefined,
      userDetails: undefined,
      message: undefined,
    };
  }

  if (!res || typeof res !== 'object') {
    return {
      status: false,
      token: undefined,
      userDetails: undefined,
      message: undefined,
    };
  }

  const rawStatus = res.status ?? res.Status ?? res.success ?? res.Success;
  const status = typeof rawStatus === 'boolean' ? rawStatus : undefined;
  const message = res.message ?? res.Message;

  const rawToken =
    res.token ??
    res.Token ??
    res.jwtToken ??
    res.JwtToken ??
    res.accessToken ??
    res.AccessToken ??
    res.data?.token ??
    res.Data?.Token ??
    res.data?.Token ??
    res.Data?.token ??
    res.data?.jwtToken ??
    res.Data?.JwtToken ??
    res.data?.accessToken ??
    res.Data?.AccessToken ??
    res.result?.token ??
    res.Result?.Token ??
    res.result?.Token ??
    res.Result?.token ??
    res.result?.jwtToken ??
    res.Result?.JwtToken;
  const token = typeof rawToken === 'string' && rawToken.trim().length > 0 ? rawToken.trim() : undefined;

  const hasDataProperty = 'data' in res || 'Data' in res;
  const rawDataProp = res.data ?? res.Data;
  const dataIsNull = hasDataProperty && (rawDataProp === null || rawDataProp === undefined);

  const rawContainer = res.data ?? res.Data ?? res.result ?? res.Result;
  let userDetails: Record<string, any> | undefined;
  if (rawContainer && typeof rawContainer === 'object' && !Array.isArray(rawContainer)) {
    const nestedUser =
      rawContainer.user ??
      rawContainer.User ??
      rawContainer.person ??
      rawContainer.Person ??
      rawContainer.userDetails ??
      rawContainer.UserDetails;
    if (nestedUser && typeof nestedUser === 'object' && !Array.isArray(nestedUser)) {
      userDetails = { ...nestedUser };
    } else if (!('token' in rawContainer || 'Token' in rawContainer)) {
      userDetails = { ...rawContainer };
    }
  }

  const userImg =
    res.imageUrl ??
    res.ImageUrl ??
    res.profileImageUrl ??
    res.ProfileImageUrl ??
    res.profileImage ??
    res.ProfileImage ??
    res.avatarUrl ??
    res.AvatarUrl ??
    userDetails?.imageUrl ??
    userDetails?.ImageUrl ??
    userDetails?.profileImageUrl ??
    userDetails?.ProfileImageUrl ??
    userDetails?.profileImage ??
    userDetails?.ProfileImage ??
    userDetails?.avatarUrl ??
    userDetails?.AvatarUrl;

  if (userImg) {
    userDetails = { ...(userDetails || {}) };
    userDetails.imageUrl = userImg;
    userDetails.ImageUrl = userImg;
    userDetails.profileImageUrl = userImg;
    userDetails.ProfileImageUrl = userImg;
  }

  return { status, token, userDetails, message, dataIsNull };
};

export const refreshLoginToken = async (tokenOverride?: string): Promise<UserLoginResponse> => {
  const headers: Record<string, string> = {
    accept: '*/*',
  };
  if (tokenOverride) {
    headers['Authorization'] = `Bearer ${tokenOverride}`;
  }
  const response = await api.post('/User/RefreshLoginToken', '', {
    headers,
  });
  return response.data;
};

let pendingLoginTokenRefresh: Promise<RefreshLoginTokenResult> | null = null;

export const refreshAndStoreLoginToken = async (
  tokenOverride?: string
): Promise<RefreshLoginTokenResult> => {
  if (pendingLoginTokenRefresh) {
    return pendingLoginTokenRefresh;
  }

  const effectiveToken = tokenOverride?.trim() || getToken()?.trim() || '';
  if (!effectiveToken) {
    emitAuthSessionExpired();
    return {
      ok: false,
      expired: true,
      message: 'No stored authentication token found.',
    };
  }

  pendingLoginTokenRefresh = (async (): Promise<RefreshLoginTokenResult> => {
    try {
      const res: unknown = await refreshLoginToken(effectiveToken);
      const isNullOrEmpty =
        res === null ||
        res === undefined ||
        (typeof res === 'string' && res.trim().length === 0);
      const parsed = extractUserLoginResponseData(res);
      const dataIsNullWithoutToken = Boolean((parsed as any).dataIsNull) && !parsed.token;

      if (isNullOrEmpty || dataIsNullWithoutToken || parsed.status === false || !parsed.token) {
        clearLastTokenRefreshTime();
        emitAuthSessionExpired();
        return {
          ok: false,
          expired: true,
          message: parsed.message || 'Session expired. Please sign in again.',
          response: res as UserLoginResponse,
        };
      }

      saveToken(parsed.token);
      saveLastTokenRefreshTime();
      saveCurrentDeviceSessionIds(extractDeviceSessionIdsFromPayload(res));

      let mergedUserDetails: any;
      if (parsed.userDetails && typeof parsed.userDetails === 'object') {
        const existing = getUserDetails() || {};
        mergedUserDetails = { ...existing, ...parsed.userDetails };
        saveUserDetails(mergedUserDetails);
        saveCurrentDeviceSessionIds(extractDeviceSessionIdsFromPayload(mergedUserDetails));
      }

      return {
        ok: true,
        expired: false,
        token: parsed.token,
        userDetails: mergedUserDetails,
        message: parsed.message,
        response: res as UserLoginResponse,
      };
    } catch (err: any) {
      const httpStatus = err?.response?.status;
      const errData = err?.response?.data;
      const expired = httpStatus === 401 || httpStatus === 403;
      if (expired) {
        clearLastTokenRefreshTime();
        emitAuthSessionExpired();
      }
      const message =
        errData?.message ||
        errData?.Message ||
        (expired ? 'Session expired. Please sign in again.' : 'Failed to refresh login token.');
      return {
        ok: false,
        expired,
        message,
      };
    } finally {
      pendingLoginTokenRefresh = null;
    }
  })();

  return pendingLoginTokenRefresh;
};

export const createDirectChat = async (recipientPersonId: number) => {
  const response = await api.post(`/Chat/CreateChat?recipientPersonId=${recipientPersonId}`);
  return response.data;
};

const fileToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = error => reject(error);
  });
};

export const createGroupChat = async (name: string, description: string, participantPersonIds: number[], imageFile: File | null) => {
  let imageUrl = "";
  if (imageFile) {
    imageUrl = await fileToBase64(imageFile);
  }

  const payload = {
    name,
    description,
    imageUrl,
    participantPersonIds
  };
  
  const response = await api.post(`/Chat/CreateGroupChat`, payload, {
    headers: {
      'Content-Type': 'application/json',
      'accept': '*/*'
    }
  });
  return response.data;
};

export const getChatById = async (id: number) => {
  const response = await api.get(`/Chat/GetChatById?id=${id}`);
  return response.data;
};

export const getMyChats = async () => {
  const response = await api.get('/Chat/GetMyChats');
  return response.data;
};

export const removeParticipant = async (chatId: number, recipientId: number) => {
  const response = await api.put(`/Chat/RemoveParticipant?chatId=${chatId}&recipientId=${recipientId}`);
  return response.data;
};

export const addParticipants = async (chatId: number, personIds: number[]) => {
  const response = await api.post(`/Chat/AddParticipant?chatId=${chatId}`, { personIds });
  return response.data;
};

export const base64ToBlob = (base64Data: string, contentType: string = '') => {
  try {
    const sliceSize = 1024;
    const block = base64Data.split(";");
    const realData = block.length > 1 ? (block[1].includes(",") ? block[1].split(",")[1] : block[1]) : base64Data;
    
    // Ensure realData is a valid base64 (very basic check)
    if (!realData || realData.trim() === "") {
      return new Blob([''], { type: contentType });
    }

    const byteCharacters = atob(realData.replace(/\s/g, ''));
    const byteArrays = [];

    for (let offset = 0; offset < byteCharacters.length; offset += sliceSize) {
      const slice = byteCharacters.slice(offset, offset + sliceSize);

      const byteNumbers = new Array(slice.length);
      for (let i = 0; i < slice.length; i++) {
        byteNumbers[i] = slice.charCodeAt(i);
      }

      const byteArray = new Uint8Array(byteNumbers);
      byteArrays.push(byteArray);
    }

    return new Blob(byteArrays, { type: contentType });
  } catch (err) {
    console.error("base64ToBlob error:", err);
    return new Blob([''], { type: contentType });
  }
};

const blobToBase64 = (blob: Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      resolve(reader.result as string);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
};

export const sendMessage = async (data: {
  chatId: number;
  content?: string;
  type: number;
  attachments: any[];
  replyToMessageId?: number | null;
  replyMessageId?: number | null;
}, options?: { signal?: AbortSignal }) => {
  const formData = new FormData();
  const effectiveReplyId = data.replyToMessageId ?? data.replyMessageId;
  formData.append('ChatId', data.chatId.toString());
  formData.append('Content', data.content || '');
  formData.append('Type', data.type.toString());
  if (effectiveReplyId !== undefined && effectiveReplyId !== null && Number(effectiveReplyId) > 0) {
    formData.append('ReplyToMessageId', Number(effectiveReplyId).toString());
  }

  // Also append with prefix sendMessageDto. for maximum model binder compatibility
  formData.append('sendMessageDto.ChatId', data.chatId.toString());
  formData.append('sendMessageDto.Content', data.content || '');
  formData.append('sendMessageDto.Type', data.type.toString());
  if (effectiveReplyId !== undefined && effectiveReplyId !== null && Number(effectiveReplyId) > 0) {
    formData.append('sendMessageDto.ReplyToMessageId', Number(effectiveReplyId).toString());
  }

  if (data.attachments && data.attachments.length > 0) {
    for (let i = 0; i < data.attachments.length; i++) {
      const att = data.attachments[i];
      let fileBlob: Blob;
      if (att.filePath && typeof att.filePath === 'string' && att.filePath.startsWith('data:')) {
        fileBlob = base64ToBlob(att.filePath, att.contentType);
      } else if (att.filePath instanceof Blob || att.filePath instanceof File) {
        fileBlob = att.filePath;
      } else {
        fileBlob = new Blob([''], { type: att.contentType || 'application/octet-stream' });
      }

      // Append with indices as requested: attachments[i].Field
      formData.append(`attachments[${i}].FileName`, att.fileName || 'file');
      formData.append(`attachments[${i}].FilePath`, fileBlob, att.fileName || 'file');
      formData.append(`attachments[${i}].Type`, (att.type || att.messageType || 0).toString());
      formData.append(`attachments[${i}].MessageType`, (att.type || att.messageType || 0).toString());
      formData.append(`attachments[${i}].FileSize`, (att.fileSize || 0).toString());
      formData.append(`attachments[${i}].ThumbnailPath`, att.thumbnailPath || '');
      
      // Also append to sendMessageDto.Attachments
      formData.append(`sendMessageDto.Attachments[${i}].FileName`, att.fileName || 'file');
      formData.append(`sendMessageDto.Attachments[${i}].FilePath`, fileBlob, att.fileName || 'file');
      formData.append(`sendMessageDto.Attachments[${i}].Type`, (att.type || att.messageType || 0).toString());
      formData.append(`sendMessageDto.Attachments[${i}].MessageType`, (att.type || att.messageType || 0).toString());
      formData.append(`sendMessageDto.Attachments[${i}].FileSize`, (att.fileSize || 0).toString());
      formData.append(`sendMessageDto.Attachments[${i}].ThumbnailPath`, att.thumbnailPath || '');
    }
  }

  const response = await api.post('/Message/SendMessage', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
    signal: options?.signal
  });
  return response.data;
};

export const editMessage = async (data: { messageId: number; content: string }) => {
  const response = await api.post('/Message/EditMessage', data);
  return response.data;
};

export const getChatMessages = async (chatId: number, page: number = 1, pageSize: number = 100) => {
  const response = await api.get(`/Message/GetChatMessages?chatId=${chatId}&page=${page}&pageSize=${pageSize}`);
  return response.data;
};

export const deleteMessage = async (messageId: number) => {
  const response = await api.post(`/Message/DeleteMessage?messageId=${messageId}`);
  return response.data;
};

export const getUnreadCount = async (chatId: number) => {
  const response = await api.get(`/Message/GetUnreadCount?chatId=${chatId}`);
  return response.data;
};

export const updateGroupChat = async (chatId: number, name?: string, description?: string, imageFile?: File | null) => {
  let imageUrl = "";
  if (imageFile) {
    imageUrl = await fileToBase64(imageFile);
  }

  const payload = {
    chatId,
    name: name || "",
    description: description || "",
    imageUrl
  };
  
  const response = await api.put(`/Chat/UpdateGroupChat`, payload, {
    headers: {
      'Content-Type': 'application/json',
      'accept': '*/*'
    }
  });
  return response.data;
};

export const deleteChat = async (chatId: number) => {
  const response = await api.put(`/Chat/DeleteChat?chatId=${chatId}`);
  return response.data;
};

export const sendTypingStatus = async (chatId: number, action: string = 'typing') => {
  const response = await api.post(`/Message/Typing?chatId=${chatId}&action=${encodeURIComponent(action)}`);
  return response.data;
};

export const joinChatRoom = async (chatId: number) => {
  const response = await api.post(`/Chat/JoinChat?chatId=${chatId}`);
  return response.data;
};

export const getAllActions = async () => {
  const response = await api.post('/Action/GetAllActions', '');
  return response.data;
};

export const activateDeactivateAction = async (id: number) => {
  const response = await api.post(`/Action/ActivateDeactivateAction?id=${id}`, '');
  return response.data;
};

export const getAllExternals = async () => {
  const response = await api.post('/External/GetAllExternals', '');
  return filterResponseEntities(response.data);
};

export const updateExternal = async (external: any) => {
  try {
    const response = await api.put('/External/UpdateExternal', external);
    return response.data;
  } catch (err) {
    try {
      const response = await api.post('/External/UpdateExternal', external);
      return response.data;
    } catch (err2) {
      const id = external.id ?? external.Id;
      const response = await api.post(`/External/ActivateDeactivateExternal?id=${id}`, '');
      return response.data;
    }
  }
};

export const activateDeactivateExternal = async (id: number | string, payload?: any) => {
  if (payload) {
    try {
      const response = await api.put('/External/UpdateExternal', payload);
      return response.data;
    } catch (e) {
      console.warn('UpdateExternal PUT failed, attempting ActivateDeactivateExternal fallback:', e);
    }
  }
  try {
    const response = await api.post(`/External/ActivateDeactivateExternal?id=${id}`, '');
    return response.data;
  } catch (err) {
    try {
      const response = await api.put(`/External/UpdateExternal`, payload || { id, isActive: false });
      return response.data;
    } catch (e) {
      const response = await api.put(`/External/ToggleExternal?id=${id}`);
      return response.data;
    }
  }
};

export const triggerExternal = async (id: number | string) => {
  const response = await api.post(`/External/TriggerExternal?id=${id}`, '');
  return response.data;
};

export const startCall = async (chatId: number, type: number) => {
  const response = await api.post('/Call/StartCall', { chatId, type });
  return response.data;
};

export const endCall = async (callId: number) => {
  const response = await api.post(`/Call/EndCall?callId=${callId}`, '');
  return response.data;
};

export const acceptCall = async (callId: number) => {
  const response = await api.post(`/Call/AcceptCall?callId=${callId}`, '');
  return response.data;
};

export const rejectCall = async (callId: number) => {
  const response = await api.post(`/Call/RejectCall?callId=${callId}`, '');
  return response.data;
};

export const getCallLogs = async (page: number = 1, pageSize: number = 50) => {
  const response = await api.get(`/Call/GetCallLogs`, {
    params: { page, pageSize }
  });
  return response.data;
};

export interface LiveKitTokenResponse {
  serverUrl: string;
  participantToken: string;
  roomName: string;
  identity: string;
  expiresAtUtc: string;
}

export interface LiveKitParticipantDto {
  identity: string;
  name: string;
}

export interface LiveKitEnsureRoomResponse {
  callId: number;
  roomName: string;
  createdOrAlreadyExists: boolean;
}

const unwrapApiPayload = (payload: any): any => {
  if (!payload || typeof payload !== 'object') return payload;
  if ('data' in payload && payload.data !== undefined && payload.data !== null) return payload.data;
  if ('Data' in payload && payload.Data !== undefined && payload.Data !== null) return payload.Data;
  if ('result' in payload && payload.result !== undefined && payload.result !== null) return payload.result;
  if ('Result' in payload && payload.Result !== undefined && payload.Result !== null) return payload.Result;
  return payload;
};

export const ensureLiveCallRoom = async (callId: number): Promise<LiveKitEnsureRoomResponse> => {
  const response = await api.post(`/Live/EnsureRoom?callId=${encodeURIComponent(String(callId))}`, '');
  const raw = unwrapApiPayload(response.data);
  return {
    callId: Number(raw?.callId ?? raw?.CallId ?? callId),
    roomName: String(raw?.roomName ?? raw?.RoomName ?? ''),
    createdOrAlreadyExists: Boolean(raw?.createdOrAlreadyExists ?? raw?.CreatedOrAlreadyExists ?? true),
  };
};

export const getLiveCallToken = async (callId: number): Promise<LiveKitTokenResponse> => {
  const response = await api.post(`/Live/Token?callId=${encodeURIComponent(String(callId))}`, '');
  const raw = unwrapApiPayload(response.data);
  const serverUrl = String(raw?.serverUrl ?? raw?.ServerUrl ?? '').trim();
  const participantToken = String(raw?.participantToken ?? raw?.ParticipantToken ?? '').trim();
  if (!serverUrl || !participantToken) {
    throw new Error('Could not obtain valid LiveKit credentials');
  }
  return {
    serverUrl,
    participantToken,
    roomName: String(raw?.roomName ?? raw?.RoomName ?? ''),
    identity: String(raw?.identity ?? raw?.Identity ?? ''),
    expiresAtUtc: String(raw?.expiresAtUtc ?? raw?.ExpiresAtUtc ?? ''),
  };
};

export const getLiveCallParticipants = async (callId: number): Promise<LiveKitParticipantDto[]> => {
  const response = await api.get(`/Live/Participants`, {
    params: { callId },
  });
  const raw = unwrapApiPayload(response.data);
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.participants)
    ? raw.participants
    : Array.isArray(raw?.Participants)
    ? raw.Participants
    : [];
  return list
    .map((p: any) => ({
      identity: String(p?.identity ?? p?.Identity ?? '').trim(),
      name: String(p?.name ?? p?.Name ?? '').trim(),
    }))
    .filter((p: LiveKitParticipantDto) => Boolean(p.identity));
};

export const getAllUtilities = async () => {
  const response = await api.post('/Utility/GetAllUtilities', '');
  return response.data;
};

export const createUtility = async (payload: {
  utilityName: string;
  utilityType: number;
  utilityComponent?: number | null;
  timeOut?: number | null;
  actionIds?: number[];
  maxWaterLevel?: number | null;
  minWaterLevel?: number | null;
}) => {
  const response = await api.post('/Utility/CreateUtility', payload, {
    headers: {
      'Content-Type': 'application/json',
      'accept': '*/*'
    }
  });
  return response.data;
};

export const updateUtility = async (payload: {
  id: number;
  utilityName: string;
  utilityId: string;
  utilityType: number;
  utilityComponent?: number | null;
  isActive: boolean;
  timeOut?: number | null;
  currentLevel?: number | null;
  voltageLevel?: number | null;
  powerConsumption?: number | null;
  powerConsumptionToday?: number | null;
  actionIds?: number[];
  currentWaterLevel?: number | null;
  maxWaterLevel?: number | null;
  minWaterLevel?: number | null;
}) => {
  const response = await api.put('/Utility/UpdateUtility', payload, {
    headers: {
      'Content-Type': 'application/json',
      'accept': '*/*'
    }
  });
  return response.data;
};

export const deleteUtility = async (utilityId: number | string) => {
  const response = await api.put(`/Utility/DeleteUtility?utilityId=${encodeURIComponent(String(utilityId))}`, '');
  return response.data;
};

export const getAttachmentFilePointer = (att: any): string | undefined => {
  if (!att) return undefined;
  const raw = att.fileId ?? att.FileId ?? att.fileUrl ?? att.FileUrl ?? att.filePath ?? att.FilePath;
  return raw ? String(raw) : undefined;
};

export const getRecordingFilePointer = (rec: any): string | undefined => {
  if (!rec) return undefined;
  const raw =
    rec.fileId ??
    rec.FileId ??
    rec.recordingPath ??
    rec.RecordingPath ??
    rec.filePath ??
    rec.FilePath ??
    rec.url ??
    rec.Url ??
    rec.streamUrl ??
    rec.StreamUrl;
  return raw ? String(raw) : undefined;
};

export const getImageUrl = (img?: string) => {
  if (!img) return undefined;
  const trimmed = img.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.includes('images.unsplash.com')) {
    return trimmed;
  }

  // Check if it's a long raw base64 encoded string without data prefix (not a fileId)
  if (
    trimmed.length > 150 &&
    !trimmed.startsWith('FILE') &&
    !trimmed.includes('/') &&
    !trimmed.includes('?') &&
    /^[a-zA-Z0-9+/=]+$/.test(trimmed)
  ) {
    return `data:image/jpeg;base64,${trimmed}`;
  }

  const fileIdMatch = trimmed.match(/[?&]fileId=([^&#]+)/i);
  if (fileIdMatch && fileIdMatch[1]) {
    let decoded = fileIdMatch[1];
    try {
      decoded = decodeURIComponent(fileIdMatch[1]);
    } catch {
      // keep raw
    }
    return `${getBaseUrl()}/Home_Security/Files/GetFileData?fileId=${encodeURIComponent(decoded)}`;
  }

  let fileId = trimmed;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      const qId = parsed.searchParams.get('fileId') || parsed.searchParams.get('FileId');
      if (qId) {
        fileId = qId;
      } else {
        const pathname = parsed.pathname.replace(/^\/+/, '');
        fileId = pathname.toLowerCase().startsWith('storage/') ? pathname.slice('storage/'.length) : pathname;
      }
    } catch {
      fileId = trimmed;
    }
  } else {
    const normalized = trimmed.replace(/\\/g, '/').replace(/^\/+/, '');
    fileId = normalized.toLowerCase().startsWith('storage/') ? normalized.slice('storage/'.length) : normalized;
  }

  return `${getBaseUrl()}/Home_Security/Files/GetFileData?fileId=${encodeURIComponent(fileId)}`;
};

export const getCameraHlsUrl = (cameraId: string | number): string => {
  return `${getBaseUrl()}/Home_Security/Camera/${encodeURIComponent(String(cameraId))}/hls/live.m3u8`;
};



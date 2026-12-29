import * as signalR from '@microsoft/signalr';
import { getToken, getBaseUrl } from './api';

// Create real internal connection
let activeHomeConnection = new signalR.HubConnectionBuilder()
  .withUrl(`${getBaseUrl()}/HomeSecurityHub`, {
    accessTokenFactory: () => getToken() || ''
  })
  .withAutomaticReconnect()
  .build();

activeHomeConnection.onreconnected(async () => {
  console.log('SignalR HomeSecurityHub Reconnected.');
  const token = getToken();
  if (token) {
    try {
      await activeHomeConnection.invoke("AddPersonRole", token);
      await activeHomeConnection.invoke("AddPerson", token);
      console.log('[SignalR] AddPersonRole and AddPerson invoked on reconnect.');
    } catch (err) {
      console.warn('[SignalR] Failed to invoke AddPersonRole/AddPerson on reconnect:', err);
    }
  }
});

// Logging Interceptors & Registrations Map
const homeCallbackMap = new Map<string, Map<any, any>>();

interface CallbackRegistration {
  methodName: string;
  newMethod: (...args: any[]) => void;
}

const homeRegisteredCallbacks: CallbackRegistration[] = [];

// Proxy Hub Connection that remains static module but delegates dynamically to active instance
export const homeSecurityHubConnection = new Proxy({}, {
  get(target, prop, receiver) {
    if (prop === 'on') {
      return (methodName: string, newMethod: (...args: any[]) => void) => {
        // Track the registration for reconnection rebuilds
        homeRegisteredCallbacks.push({ methodName, newMethod });
        
        if (!homeCallbackMap.has(methodName)) {
          homeCallbackMap.set(methodName, new Map());
        }
        const methodMap = homeCallbackMap.get(methodName)!;

        const wrappedMethod = (...args: any[]) => {
          console.log(`%c[SignalR HomeHub Event: "${methodName}"]`, 'color: #0088cc; font-weight: bold; font-size: 11px', 'Response:', ...args);
          newMethod(...args);
        };
        methodMap.set(newMethod, wrappedMethod);
        
        activeHomeConnection.on(methodName, wrappedMethod);
      };
    }
    
    if (prop === 'off') {
      return (methodName: string, method?: (...args: any[]) => void) => {
        // Remove from tracking registry
        if (method) {
          const idx = homeRegisteredCallbacks.findIndex(r => r.methodName === methodName && r.newMethod === method);
          if (idx !== -1) homeRegisteredCallbacks.splice(idx, 1);
        } else {
          let idx = homeRegisteredCallbacks.findIndex(r => r.methodName === methodName);
          while (idx !== -1) {
            homeRegisteredCallbacks.splice(idx, 1);
            idx = homeRegisteredCallbacks.findIndex(r => r.methodName === methodName);
          }
        }

        if (method) {
          const wrapped = homeCallbackMap.get(methodName)?.get(method);
          if (wrapped) {
            activeHomeConnection.off(methodName, wrapped);
            homeCallbackMap.get(methodName)?.delete(method);
            return;
          }
        }
        activeHomeConnection.off(methodName, method);
      };
    }

    const value = Reflect.get(activeHomeConnection, prop);
    if (typeof value === 'function') {
      return value.bind(activeHomeConnection);
    }
    return value;
  },
  set(target, prop, value, receiver) {
    return Reflect.set(activeHomeConnection, prop, value);
  }
}) as signalR.HubConnection;

let activeStartPromise: Promise<void> | null = null;
const joinedChatIds = new Set<number>();
const inFlightJoinChats = new Map<number, Promise<boolean>>();
const joinedRestChatIds = new Set<number>();
let joinedForUserKey: string | null = null;

const getCurrentUserSessionKey = (): string | null => {
  try {
    const raw = localStorage.getItem('user_details');
    if (raw) {
      const parsed = JSON.parse(raw);
      const id = parsed?.personId ?? parsed?.PersonId ?? parsed?.id ?? parsed?.Id;
      if (id !== undefined && id !== null && String(id) !== '') {
        return `user:${id}`;
      }
    }
  } catch {
    // ignore storage parse issues
  }
  const token = getToken();
  return token ? 'session:active' : null;
};

const syncJoinedChatSession = () => {
  const sessionKey = getCurrentUserSessionKey();
  if (sessionKey !== joinedForUserKey) {
    joinedChatIds.clear();
    inFlightJoinChats.clear();
    joinedRestChatIds.clear();
    joinedForUserKey = sessionKey;
  }
};

export const resetJoinedChats = () => {
  joinedChatIds.clear();
  inFlightJoinChats.clear();
  joinedRestChatIds.clear();
  joinedForUserKey = null;
};

export const hasJoinedSignalRChat = (chatId: number): boolean => {
  syncJoinedChatSession();
  return joinedChatIds.has(Number(chatId));
};

export const markChatUnjoined = (chatId: number) => {
  const parsed = Number(chatId);
  if (!parsed || isNaN(parsed)) return;
  joinedChatIds.delete(parsed);
  inFlightJoinChats.delete(parsed);
  joinedRestChatIds.delete(parsed);
};

export const shouldCallJoinChatRest = (chatId: number): boolean => {
  syncJoinedChatSession();
  const parsed = Number(chatId);
  if (!parsed || isNaN(parsed)) return false;
  if (joinedRestChatIds.has(parsed)) return false;
  joinedRestChatIds.add(parsed);
  return true;
};

export const unmarkJoinChatRest = (chatId: number) => {
  joinedRestChatIds.delete(Number(chatId));
};

export const joinSignalRChatOnce = async (
  chatId: number,
  options?: { force?: boolean }
): Promise<boolean> => {
  const parsedId = Number(chatId);
  if (!parsedId || isNaN(parsedId)) return false;

  syncJoinedChatSession();

  if (!options?.force && joinedChatIds.has(parsedId)) {
    return true;
  }

  const existing = inFlightJoinChats.get(parsedId);
  if (existing && !options?.force) {
    return existing;
  }

  const joinPromise = (async (): Promise<boolean> => {
    try {
      if (activeHomeConnection.state !== signalR.HubConnectionState.Connected) {
        await startHomeSecurityHub();
      }
      if (activeHomeConnection.state !== signalR.HubConnectionState.Connected) {
        return false;
      }
      await activeHomeConnection.invoke("JoinChat", parsedId);
      joinedChatIds.add(parsedId);
      console.log(`[SignalR] Joined chat room once: ${parsedId}`);
      return true;
    } catch (err: any) {
      console.warn(`[SignalR] Failed to join chat room ${parsedId}:`, err?.message || err);
      return false;
    } finally {
      inFlightJoinChats.delete(parsedId);
    }
  })();

  inFlightJoinChats.set(parsedId, joinPromise);
  return joinPromise;
};

export const startHomeSecurityHub = async () => {
  if (activeHomeConnection.state === signalR.HubConnectionState.Connected) {
    return;
  }
  if (activeStartPromise) {
    await activeStartPromise;
    return;
  }
  if (activeHomeConnection.state === signalR.HubConnectionState.Disconnected) {
    activeStartPromise = (async () => {
      try {
        await activeHomeConnection.start();
        console.log('SignalR HomeSecurityHub Connected.');
        const token = getToken();
        if (token) {
          await activeHomeConnection.invoke("AddPersonRole", token);
          await activeHomeConnection.invoke("AddPerson", token);
          console.log('[SignalR] AddPersonRole and AddPerson invoked on connect.');
        }
      } catch (err) {
        console.log('Error connecting to HomeSecurityHub: ', err);
      } finally {
        activeStartPromise = null;
      }
    })();
    await activeStartPromise;
  }
};

export const rebuildHubConnections = async () => {
  const baseUrl = getBaseUrl();
  console.log('[SignalR] Rebuilding and reconnecting SignalR Hubs with Base URL:', baseUrl);
  resetJoinedChats();

  // 1. Stop existing active connection
  try {
    if (activeHomeConnection.state !== signalR.HubConnectionState.Disconnected) {
      await activeHomeConnection.stop();
    }
  } catch (e) {
    console.warn('[SignalR] Error stopping old Home Hub:', e);
  }

  // 2. Clear old wraps
  homeCallbackMap.clear();

  // 3. Create fresh connection
  activeHomeConnection = new signalR.HubConnectionBuilder()
    .withUrl(`${baseUrl}/HomeSecurityHub`, {
      accessTokenFactory: () => getToken() || ''
    })
    .withAutomaticReconnect()
    .build();

  activeHomeConnection.onreconnected(async () => {
    console.log('SignalR HomeSecurityHub Reconnected.');
    const token = getToken();
    if (token) {
      try {
        await activeHomeConnection.invoke("AddPersonRole", token);
        await activeHomeConnection.invoke("AddPerson", token);
        console.log('[SignalR] AddPersonRole and AddPerson invoked on reconnect.');
      } catch (err) {
        console.warn('[SignalR] Failed to invoke AddPersonRole/AddPerson on reconnect:', err);
      }
    }
  });

  // 4. Re-apply all registered listeners
  // Re-register Home Hub event listeners
  for (const { methodName, newMethod } of homeRegisteredCallbacks) {
    if (!homeCallbackMap.has(methodName)) {
      homeCallbackMap.set(methodName, new Map());
    }
    const methodMap = homeCallbackMap.get(methodName)!;
    const wrappedMethod = (...args: any[]) => {
      console.log(`%c[SignalR HomeHub Event: "${methodName}"]`, 'color: #0088cc; font-weight: bold; font-size: 11px', 'Response:', ...args);
      newMethod(...args);
    };
    methodMap.set(newMethod, wrappedMethod);
    activeHomeConnection.on(methodName, wrappedMethod);
  }

  // 5. Restart connection if user is logged in
  const token = localStorage.getItem('auth_token');
  const verified = localStorage.getItem('auth_verified') === 'true';
  if (token && verified) {
    await startHomeSecurityHub();
  }
};

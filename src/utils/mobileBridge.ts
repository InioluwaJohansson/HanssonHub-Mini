import type { ViewType } from '../components/BottomNav';
import type { HapticType } from './haptics';

export interface SafeAreaInsets {
  top?: number | string;
  right?: number | string;
  bottom?: number | string;
  left?: number | string;
}

export type HostInboundMessage =
  | { type: 'set-safe-area'; payload?: SafeAreaInsets }
  | { type: 'set-theme'; payload?: 'light' | 'dark' | 'system' }
  | { type: 'navigate'; payload?: ViewType | { view: ViewType } }
  | { type: 'lock' }
  | { type: 'back' };

export interface HostMessageHandlers {
  onNavigate?: (view: ViewType) => void;
  onSetTheme?: (theme: 'light' | 'dark' | 'system') => void;
  onLock?: () => void;
  onBack?: () => void;
  onSetSafeArea?: (insets: SafeAreaInsets) => void;
}

declare global {
  interface Window {
    ReactNativeWebView?: {
      postMessage?: (message: string) => void;
    };
    flutter_inappwebview?: {
      callHandler?: (handlerName: string, ...args: unknown[]) => unknown;
    };
    Android?: {
      postMessage?: (message: string) => void;
      onEvent?: (message: string) => void;
    };
    Capacitor?: {
      isNativePlatform?: () => boolean;
    };
    webkit?: {
      messageHandlers?: {
        homeSecurity?: {
          postMessage?: (message: unknown) => void;
        };
        [key: string]: { postMessage?: (message: unknown) => void } | undefined;
      };
    };
    __HOME_SECURITY_BRIDGE__?: {
      receive: (message: string | HostInboundMessage) => void;
      isEmbedded: () => boolean;
    };
  }
}

const VALID_VIEWS: ViewType[] = [
  'dashboard',
  'facilities',
  'cameras',
  'doors',
  'actions',
  'externals',
  'utilities',
  'chats',
  'logs',
  'settings',
];

const toCssLength = (value?: number | string): string | null => {
  if (value === undefined || value === null) return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `${Math.max(0, value)}px`;
  }
  const str = String(value).trim();
  return str.length > 0 ? str : null;
};

/**
 * Applies native host-supplied safe-area insets to root CSS variables.
 */
export const applySafeAreaInsets = (insets?: SafeAreaInsets): void => {
  if (typeof document === 'undefined' || !insets) return;
  const root = document.documentElement;
  const top = toCssLength(insets.top);
  const right = toCssLength(insets.right);
  const bottom = toCssLength(insets.bottom);
  const left = toCssLength(insets.left);

  if (top !== null) root.style.setProperty('--safe-area-top', top);
  if (right !== null) root.style.setProperty('--safe-area-right', right);
  if (bottom !== null) root.style.setProperty('--safe-area-bottom', bottom);
  if (left !== null) root.style.setProperty('--safe-area-left', left);
};

/**
 * Detects whether the app is running inside a mobile WebView, native shell
 * (React Native, Flutter, Capacitor, iOS WKWebView, Android WebView), iframe,
 * or explicitly launched with ?embed=1 / ?webview=1.
 */
export const isEmbeddedMobileApp = (): boolean => {
  if (typeof window === 'undefined') return false;

  try {
    const params = new URLSearchParams(window.location.search);
    const embedFlag = params.get('embed') || params.get('webview') || params.get('embedded');
    if (embedFlag === '1' || embedFlag === 'true' || embedFlag === 'yes') {
      return true;
    }

    if (window.ReactNativeWebView?.postMessage) return true;
    if (window.flutter_inappwebview?.callHandler) return true;
    if (window.Android?.postMessage || window.Android?.onEvent) return true;
    if (window.Capacitor?.isNativePlatform?.()) return true;
    if (window.webkit?.messageHandlers?.homeSecurity) return true;

    const protocol = window.location.protocol;
    if (protocol === 'file:' || protocol === 'capacitor:' || protocol === 'ionic:') {
      return true;
    }

    // Detect embedded iframe context
    try {
      if (window.self !== window.top) return true;
    } catch {
      return true;
    }

    // Detect common Android / iOS WebView user agents
    const ua = navigator.userAgent || '';
    if (/\bwv\b/i.test(ua)) return true;
    const isIOS = /iPhone|iPad|iPod/i.test(ua);
    const isSafari = /Safari/i.test(ua);
    const isOtherIOSBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
    if (isIOS && !isSafari && !isOtherIOSBrowser) return true;
  } catch {
    return false;
  }

  return false;
};

/**
 * Sends a structured event to any attached native mobile host or parent iframe.
 */
export const postToHost = (type: string, payload?: unknown): void => {
  if (typeof window === 'undefined') return;
  const message = {
    source: 'home-security',
    type,
    payload: payload ?? null,
    timestamp: Date.now(),
  };
  const serialized = JSON.stringify(message);

  try {
    window.ReactNativeWebView?.postMessage?.(serialized);
  } catch {
    // Ignore host bridge errors
  }

  try {
    window.flutter_inappwebview?.callHandler?.('homeSecurity', message);
  } catch {
    // Ignore host bridge errors
  }

  try {
    window.webkit?.messageHandlers?.homeSecurity?.postMessage?.(message);
  } catch {
    // Ignore host bridge errors
  }

  try {
    if (typeof window.Android?.postMessage === 'function') {
      window.Android.postMessage(serialized);
    } else if (typeof window.Android?.onEvent === 'function') {
      window.Android.onEvent(serialized);
    }
  } catch {
    // Ignore host bridge errors
  }

  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(message, '*');
    }
  } catch {
    // Ignore cross-origin postMessage errors
  }
};

export const notifyHostReady = (info?: { view?: ViewType; theme?: 'light' | 'dark' }): void => {
  postToHost('ready', {
    embedded: isEmbeddedMobileApp(),
    view: info?.view,
    theme: info?.theme,
  });
};

export const notifyHostViewChange = (view: ViewType): void => {
  postToHost('view-change', { view });
};

export const notifyHostThemeChange = (theme: 'light' | 'dark'): void => {
  postToHost('theme-change', { theme });
};

export const notifyHostHaptic = (type: HapticType): void => {
  if (!isEmbeddedMobileApp()) return;
  postToHost('haptic', { type });
};

export const notifyHostExitApp = (): void => {
  postToHost('exit', { reason: 'back-button' });
};

const parseInboundMessage = (raw: unknown): HostInboundMessage | null => {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object') return null;

  const candidate = obj as Record<string, unknown>;
  const rawType = candidate.type;
  if (typeof rawType !== 'string') return null;

  // Accept both 'set-theme' and 'home-security:set-theme'
  const type = rawType.replace(/^home-security:/, '');
  const payload = candidate.payload;

  switch (type) {
    case 'set-safe-area':
      return { type: 'set-safe-area', payload: payload as SafeAreaInsets };
    case 'set-theme':
      if (payload === 'light' || payload === 'dark' || payload === 'system') {
        return { type: 'set-theme', payload };
      }
      return null;
    case 'navigate':
      return { type: 'navigate', payload: payload as ViewType | { view: ViewType } };
    case 'lock':
      return { type: 'lock' };
    case 'back':
      return { type: 'back' };
    default:
      return null;
  }
};

/**
 * Subscribes to inbound commands from a native mobile host or parent iframe.
 * Also registers window.__HOME_SECURITY_BRIDGE__.receive(...) for evaluateJavascript calls.
 */
export const subscribeHostMessages = (handlers: HostMessageHandlers): (() => void) => {
  if (typeof window === 'undefined') return () => {};

  const dispatch = (raw: unknown) => {
    const msg = parseInboundMessage(raw);
    if (!msg) return;

    switch (msg.type) {
      case 'set-safe-area':
        applySafeAreaInsets(msg.payload);
        handlers.onSetSafeArea?.(msg.payload || {});
        break;
      case 'set-theme':
        if (msg.payload) {
          handlers.onSetTheme?.(msg.payload);
        }
        break;
      case 'navigate': {
        const view =
          typeof msg.payload === 'string'
            ? msg.payload
            : msg.payload && typeof msg.payload === 'object'
              ? msg.payload.view
              : undefined;
        if (view && VALID_VIEWS.includes(view as ViewType)) {
          handlers.onNavigate?.(view as ViewType);
        }
        break;
      }
      case 'lock':
        handlers.onLock?.();
        break;
      case 'back':
        handlers.onBack?.();
        break;
    }
  };

  const onWindowMessage = (event: MessageEvent) => {
    dispatch(event.data);
  };

  window.addEventListener('message', onWindowMessage);
  window.__HOME_SECURITY_BRIDGE__ = {
    receive: dispatch,
    isEmbedded: isEmbeddedMobileApp,
  };

  return () => {
    window.removeEventListener('message', onWindowMessage);
    if (window.__HOME_SECURITY_BRIDGE__?.receive === dispatch) {
      delete window.__HOME_SECURITY_BRIDGE__;
    }
  };
};

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  DEFAULT_KEYBOARD_THEME,
  KeyboardThemeConfig,
  getCustomKeyboardThemes,
  getKeyboardThemeImage,
  getStoredKeyboardTheme,
  saveCustomKeyboardThemes,
  storeKeyboardTheme,
} from '../utils/keyboardPreferences';

const KEYBOARD_ENABLED_KEY = 'in_app_keyboard_enabled';
const KEYBOARD_NUMBER_ROW_KEY = 'in_app_keyboard_number_row';
const KEYBOARD_BORDERS_KEY = 'in_app_keyboard_borders';
const KEYBOARD_CLIPBOARD_KEY = 'in_app_keyboard_clipboard';
const KEYBOARD_EMOJI_KEY = 'in_app_keyboard_emojis';
const KEYBOARD_GLIDE_KEY = 'in_app_keyboard_glide';
const CLIPBOARD_HISTORY_KEY = 'gboard_clipboard_history';
const MAX_CLIPBOARD_ITEMS = 25;

export type KeyboardActionType = 'enter' | 'send' | 'search';

interface KeyboardContextValue {
  enabled: boolean;
  setEnabled: (val: boolean) => void;
  showNumberRow: boolean;
  setShowNumberRow: (val: boolean) => void;
  showKeyBorders: boolean;
  setShowKeyBorders: (val: boolean) => void;
  clipboardEnabled: boolean;
  setClipboardEnabled: (val: boolean) => void;
  emojiEnabled: boolean;
  setEmojiEnabled: (val: boolean) => void;
  glideEnabled: boolean;
  setGlideEnabled: (val: boolean) => void;
  keyboardTheme: KeyboardThemeConfig;
  setKeyboardTheme: (theme: KeyboardThemeConfig) => void;
  customKeyboardThemes: KeyboardThemeConfig[];
  addCustomKeyboardTheme: (theme: KeyboardThemeConfig) => void;
  removeCustomKeyboardTheme: (id: string) => void;
  keyboardBgImageUrl: string | null;
  isOpen: boolean;
  keyboardHeight: number;
  setKeyboardHeight: (height: number) => void;
  actionType: KeyboardActionType;
  clipboardHistory: string[];
  addClipboardItem: (text: string) => void;
  removeClipboardItem: (index: number) => void;
  clearClipboard: () => void;
  insertText: (text: string) => void;
  replaceRecentText: (oldLength: number, newText: string) => void;
  getCharBeforeCursor: () => string;
  backspace: () => void;
  moveCursor: (delta: number) => void;
  pressEnter: () => void;
  closeKeyboard: () => void;
  syncSystemClipboard: () => Promise<void>;
}

const KeyboardContext = createContext<KeyboardContextValue | null>(null);

const isEligibleTextElement = (el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement => {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.dataset.nativeKeyboard === 'true') return false;

  if (el instanceof HTMLTextAreaElement) {
    return !el.disabled && !el.readOnly;
  }

  if (el instanceof HTMLInputElement) {
    if (el.disabled || el.readOnly) return false;
    const type = (el.type || 'text').toLowerCase();
    return ['text', 'search', 'email', 'url', 'tel'].includes(type);
  }

  return false;
};

const getActionTypeForElement = (el: HTMLInputElement | HTMLTextAreaElement | null): KeyboardActionType => {
  if (!el) return 'enter';
  if (el instanceof HTMLInputElement && el.type.toLowerCase() === 'search') return 'search';
  const hint = (el.getAttribute('enterkeyhint') || '').toLowerCase();
  if (hint === 'send') return 'send';
  if (hint === 'search') return 'search';
  const placeholder = (el.placeholder || '').toLowerCase();
  if (placeholder.includes('search')) return 'search';
  if (placeholder === 'message' || placeholder.includes('caption')) return 'send';
  return 'enter';
};

const setNativeValue = (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const proto = el instanceof HTMLTextAreaElement
    ? window.HTMLTextAreaElement.prototype
    : window.HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor && descriptor.set) {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
};

const readBoolSetting = (key: string, defaultVal: boolean): boolean => {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return defaultVal;
    return raw === 'true';
  } catch {
    return defaultVal;
  }
};

export function KeyboardProvider({ children }: { children: React.ReactNode }) {
  const [enabled, setEnabledState] = useState<boolean>(() => readBoolSetting(KEYBOARD_ENABLED_KEY, false));
  const [showNumberRow, setShowNumberRowState] = useState<boolean>(() => readBoolSetting(KEYBOARD_NUMBER_ROW_KEY, true));
  const [showKeyBorders, setShowKeyBordersState] = useState<boolean>(() => readBoolSetting(KEYBOARD_BORDERS_KEY, true));
  const [clipboardEnabled, setClipboardEnabledState] = useState<boolean>(() => readBoolSetting(KEYBOARD_CLIPBOARD_KEY, true));
  const [emojiEnabled, setEmojiEnabledState] = useState<boolean>(() => readBoolSetting(KEYBOARD_EMOJI_KEY, true));
  const [glideEnabled, setGlideEnabledState] = useState<boolean>(() => readBoolSetting(KEYBOARD_GLIDE_KEY, true));

  const [keyboardTheme, setKeyboardThemeState] = useState<KeyboardThemeConfig>(() => getStoredKeyboardTheme());
  const [customKeyboardThemes, setCustomKeyboardThemes] = useState<KeyboardThemeConfig[]>(() =>
    getCustomKeyboardThemes()
  );
  const [keyboardBgImageUrl, setKeyboardBgImageUrl] = useState<string | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [actionType, setActionType] = useState<KeyboardActionType>('enter');
  const [clipboardHistory, setClipboardHistory] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(CLIPBOARD_HISTORY_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });

  const activeElRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const originalInputModeRef = useRef<WeakMap<HTMLElement, string | null>>(new WeakMap());
  const keyboardInteractUntilRef = useRef<number>(0);

  // Load IndexedDB image whenever active keyboardTheme is an image theme
  useEffect(() => {
    let alive = true;
    if (keyboardTheme.kind === 'image' && keyboardTheme.backgroundImageId) {
      getKeyboardThemeImage(keyboardTheme.backgroundImageId).then((url) => {
        if (alive) setKeyboardBgImageUrl(url);
      });
    } else {
      setKeyboardBgImageUrl(null);
    }
    return () => {
      alive = false;
    };
  }, [keyboardTheme.kind, keyboardTheme.backgroundImageId]);

  const setKeyboardTheme = useCallback((theme: KeyboardThemeConfig) => {
    setKeyboardThemeState(theme);
    storeKeyboardTheme(theme);
  }, []);

  const addCustomKeyboardTheme = useCallback((theme: KeyboardThemeConfig) => {
    setCustomKeyboardThemes((prev) => {
      const next = [theme, ...prev.filter((t) => t.id !== theme.id)].slice(0, 18);
      saveCustomKeyboardThemes(next);
      return next;
    });
    setKeyboardThemeState(theme);
    storeKeyboardTheme(theme);
  }, []);

  const removeCustomKeyboardTheme = useCallback((id: string) => {
    setCustomKeyboardThemes((prev) => {
      const next = prev.filter((t) => t.id !== id);
      saveCustomKeyboardThemes(next);
      return next;
    });
    setKeyboardThemeState((curr) => {
      if (curr.id === id) {
        storeKeyboardTheme(DEFAULT_KEYBOARD_THEME);
        return DEFAULT_KEYBOARD_THEME;
      }
      return curr;
    });
  }, []);

  const restoreInputMode = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    if (originalInputModeRef.current.has(el)) {
      const orig = originalInputModeRef.current.get(el);
      if (orig === null || orig === undefined) {
        el.removeAttribute('inputmode');
      } else {
        el.setAttribute('inputmode', orig);
      }
      originalInputModeRef.current.delete(el);
    }
  }, []);

  const persistClipboard = useCallback((items: string[]) => {
    try {
      localStorage.setItem(CLIPBOARD_HISTORY_KEY, JSON.stringify(items));
    } catch {}
  }, []);

  const addClipboardItem = useCallback((text: string) => {
    const cleaned = text.trim();
    if (!cleaned) return;
    setClipboardHistory((prev) => {
      const next = [cleaned, ...prev.filter((item) => item !== cleaned)].slice(0, MAX_CLIPBOARD_ITEMS);
      persistClipboard(next);
      return next;
    });
  }, [persistClipboard]);

  const removeClipboardItem = useCallback((index: number) => {
    setClipboardHistory((prev) => {
      const next = prev.filter((_, i) => i !== index);
      persistClipboard(next);
      return next;
    });
  }, [persistClipboard]);

  const clearClipboard = useCallback(() => {
    setClipboardHistory([]);
    persistClipboard([]);
  }, [persistClipboard]);

  const syncSystemClipboard = useCallback(async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        const text = await navigator.clipboard.readText();
        if (text && text.trim()) {
          addClipboardItem(text);
        }
      }
    } catch {
      // Clipboard read permission may be denied; keep local history
    }
  }, [addClipboardItem]);

  const setEnabled = useCallback((val: boolean) => {
    setEnabledState(val);
    try {
      localStorage.setItem(KEYBOARD_ENABLED_KEY, String(val));
    } catch {}
    if (!val) {
      restoreInputMode(activeElRef.current);
      activeElRef.current = null;
      setIsOpen(false);
    }
  }, [restoreInputMode]);

  const setShowNumberRow = useCallback((val: boolean) => {
    setShowNumberRowState(val);
    try {
      localStorage.setItem(KEYBOARD_NUMBER_ROW_KEY, String(val));
    } catch {}
  }, []);

  const setShowKeyBorders = useCallback((val: boolean) => {
    setShowKeyBordersState(val);
    try {
      localStorage.setItem(KEYBOARD_BORDERS_KEY, String(val));
    } catch {}
  }, []);

  const setClipboardEnabled = useCallback((val: boolean) => {
    setClipboardEnabledState(val);
    try {
      localStorage.setItem(KEYBOARD_CLIPBOARD_KEY, String(val));
    } catch {}
  }, []);

  const setEmojiEnabled = useCallback((val: boolean) => {
    setEmojiEnabledState(val);
    try {
      localStorage.setItem(KEYBOARD_EMOJI_KEY, String(val));
    } catch {}
  }, []);

  const setGlideEnabled = useCallback((val: boolean) => {
    setGlideEnabledState(val);
    try {
      localStorage.setItem(KEYBOARD_GLIDE_KEY, String(val));
    } catch {}
  }, []);

  const closeKeyboard = useCallback(() => {
    const el = activeElRef.current;
    setIsOpen(false);
    if (el) {
      restoreInputMode(el);
      el.blur();
      activeElRef.current = null;
    }
  }, [restoreInputMode]);

  const ensureActiveInputFocus = useCallback((el: HTMLInputElement | HTMLTextAreaElement) => {
    if (document.activeElement !== el) {
      try {
        el.focus({ preventScroll: true });
      } catch {
        try {
          el.focus();
        } catch {}
      }
    }
  }, []);

  const getCharBeforeCursor = useCallback(() => {
    const el = activeElRef.current;
    if (!el) return '';
    const start = el.selectionStart ?? el.value.length;
    if (start <= 0) return '';
    return el.value.slice(start - 1, start);
  }, []);

  const insertText = useCallback((text: string) => {
    const el = activeElRef.current;
    if (!el) return;
    ensureActiveInputFocus(el);
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const nextValue = el.value.slice(0, start) + text + el.value.slice(end);
    setNativeValue(el, nextValue);
    const nextPos = start + text.length;
    try {
      el.setSelectionRange(nextPos, nextPos);
    } catch {}
  }, [ensureActiveInputFocus]);

  const replaceRecentText = useCallback((oldLength: number, newText: string) => {
    const el = activeElRef.current;
    if (!el) return;
    ensureActiveInputFocus(el);
    const pos = el.selectionStart ?? el.value.length;
    const replaceStart = Math.max(0, pos - oldLength);
    const nextValue = el.value.slice(0, replaceStart) + newText + el.value.slice(pos);
    setNativeValue(el, nextValue);
    const nextPos = replaceStart + newText.length;
    try {
      el.setSelectionRange(nextPos, nextPos);
    } catch {}
  }, [ensureActiveInputFocus]);

  const backspace = useCallback(() => {
    const el = activeElRef.current;
    if (!el) return;
    ensureActiveInputFocus(el);
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;

    if (start !== end) {
      const nextValue = el.value.slice(0, start) + el.value.slice(end);
      setNativeValue(el, nextValue);
      try {
        el.setSelectionRange(start, start);
      } catch {}
      return;
    }

    if (start <= 0) return;

    // Handle surrogate pairs (emojis) cleanly
    const before = el.value.slice(0, start);
    const chars = Array.from(before);
    chars.pop();
    const newBefore = chars.join('');
    const nextValue = newBefore + el.value.slice(end);
    setNativeValue(el, nextValue);
    try {
      el.setSelectionRange(newBefore.length, newBefore.length);
    } catch {}
  }, [ensureActiveInputFocus]);

  const moveCursor = useCallback((delta: number) => {
    const el = activeElRef.current;
    if (!el) return;
    const pos = el.selectionStart ?? el.value.length;
    const nextPos = Math.max(0, Math.min(el.value.length, pos + delta));
    try {
      el.setSelectionRange(nextPos, nextPos);
    } catch {}
  }, []);

  const pressEnter = useCallback(() => {
    const el = activeElRef.current;
    if (!el) return;
    ensureActiveInputFocus(el);

    if (el instanceof HTMLTextAreaElement && actionType === 'enter') {
      insertText('\n');
      return;
    }

    const keyDownEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true,
    });
    const notCanceled = el.dispatchEvent(keyDownEvent);

    if (notCanceled && el instanceof HTMLInputElement && el.form) {
      el.form.requestSubmit();
    } else if (actionType === 'search') {
      closeKeyboard();
    }
  }, [actionType, closeKeyboard, ensureActiveInputFocus, insertText]);

  // Capture copy/cut globally so Gboard clipboard history stays useful
  useEffect(() => {
    const handleCopyOrCut = () => {
      try {
        const selection = window.getSelection()?.toString();
        if (selection && selection.trim()) {
          addClipboardItem(selection);
        }
      } catch {}
    };
    document.addEventListener('copy', handleCopyOrCut);
    document.addEventListener('cut', handleCopyOrCut);
    return () => {
      document.removeEventListener('copy', handleCopyOrCut);
      document.removeEventListener('cut', handleCopyOrCut);
    };
  }, [addClipboardItem]);

  // Wire global focusin/focusout when enabled
  useEffect(() => {
    if (!enabled) return;

    const markKeyboardInteraction = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('[data-gboard-keyboard="true"]')) {
        keyboardInteractUntilRef.current = Date.now() + 600;
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (!isEligibleTextElement(e.target)) {
        return;
      }
      const el = e.target;
      if (activeElRef.current && activeElRef.current !== el) {
        restoreInputMode(activeElRef.current);
      }
      if (!originalInputModeRef.current.has(el)) {
        originalInputModeRef.current.set(el, el.getAttribute('inputmode'));
      }
      el.setAttribute('inputmode', 'none');
      activeElRef.current = el;
      setActionType(getActionTypeForElement(el));
      setIsOpen(true);

      // Ensure focused input remains scrolled above the keyboard
      window.setTimeout(() => {
        try {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch {}
      }, 120);
    };

    const handleFocusOut = (e: FocusEvent) => {
      const nextTarget = e.relatedTarget as HTMLElement | null;
      if (nextTarget && nextTarget.closest('[data-gboard-keyboard="true"]')) {
        return;
      }
      if (Date.now() < keyboardInteractUntilRef.current) {
        return;
      }
      window.setTimeout(() => {
        if (Date.now() < keyboardInteractUntilRef.current) {
          return;
        }
        const active = document.activeElement;
        if (active instanceof HTMLElement && active.closest('[data-gboard-keyboard="true"]')) {
          return;
        }
        if (!isEligibleTextElement(active)) {
          restoreInputMode(activeElRef.current);
          activeElRef.current = null;
          setIsOpen(false);
        }
      }, 50);
    };

    document.addEventListener('pointerdown', markKeyboardInteraction, true);
    document.addEventListener('touchstart', markKeyboardInteraction, true);
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    return () => {
      document.removeEventListener('pointerdown', markKeyboardInteraction, true);
      document.removeEventListener('touchstart', markKeyboardInteraction, true);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
      restoreInputMode(activeElRef.current);
    };
  }, [enabled, restoreInputMode]);

  return (
    <KeyboardContext.Provider
      value={{
        enabled,
        setEnabled,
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
        keyboardBgImageUrl,
        isOpen: enabled && isOpen,
        keyboardHeight: enabled && isOpen ? keyboardHeight : 0,
        setKeyboardHeight,
        actionType,
        clipboardHistory,
        addClipboardItem,
        removeClipboardItem,
        clearClipboard,
        insertText,
        replaceRecentText,
        getCharBeforeCursor,
        backspace,
        moveCursor,
        pressEnter,
        closeKeyboard,
        syncSystemClipboard,
      }}
    >
      {children}
    </KeyboardContext.Provider>
  );
}

export function useKeyboard() {
  const ctx = useContext(KeyboardContext);
  if (!ctx) {
    throw new Error('useKeyboard must be used inside KeyboardProvider');
  }
  return ctx;
}

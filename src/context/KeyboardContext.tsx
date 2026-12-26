import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';

const KEYBOARD_ENABLED_KEY = 'in_app_keyboard_enabled';
const CLIPBOARD_HISTORY_KEY = 'gboard_clipboard_history';
const MAX_CLIPBOARD_ITEMS = 15;

export type KeyboardActionType = 'enter' | 'send' | 'search';

interface KeyboardContextValue {
  enabled: boolean;
  setEnabled: (val: boolean) => void;
  isOpen: boolean;
  actionType: KeyboardActionType;
  clipboardHistory: string[];
  addClipboardItem: (text: string) => void;
  removeClipboardItem: (index: number) => void;
  clearClipboard: () => void;
  insertText: (text: string) => void;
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

export function KeyboardProvider({ children }: { children: React.ReactNode }) {
  const [enabled, setEnabledState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(KEYBOARD_ENABLED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [isOpen, setIsOpen] = useState(false);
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

  const closeKeyboard = useCallback(() => {
    const el = activeElRef.current;
    setIsOpen(false);
    if (el) {
      restoreInputMode(el);
      el.blur();
      activeElRef.current = null;
    }
  }, [restoreInputMode]);

  const insertText = useCallback((text: string) => {
    const el = activeElRef.current;
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const nextValue = el.value.slice(0, start) + text + el.value.slice(end);
    setNativeValue(el, nextValue);
    const nextPos = start + text.length;
    try {
      el.setSelectionRange(nextPos, nextPos);
    } catch {}
  }, []);

  const backspace = useCallback(() => {
    const el = activeElRef.current;
    if (!el) return;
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
  }, []);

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
  }, [actionType, closeKeyboard, insertText]);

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
      window.setTimeout(() => {
        const active = document.activeElement;
        if (!isEligibleTextElement(active)) {
          restoreInputMode(activeElRef.current);
          activeElRef.current = null;
          setIsOpen(false);
        }
      }, 40);
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    return () => {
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
        isOpen: enabled && isOpen,
        actionType,
        clipboardHistory,
        addClipboardItem,
        removeClipboardItem,
        clearClipboard,
        insertText,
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

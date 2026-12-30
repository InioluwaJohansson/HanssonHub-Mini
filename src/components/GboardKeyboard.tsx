import React, { useState, useRef, useEffect } from 'react';
import { isEmbeddedMobileApp } from '../utils/mobileBridge';
import { motion, AnimatePresence } from 'motion/react';
import {
  Delete,
  CornerDownLeft,
  Send,
  Search,
  Smile,
  ClipboardList,
  ChevronDown,
  ArrowBigUp,
  Trash2,
  X,
  Grid2x2,
  Settings,
} from 'lucide-react';
import { useKeyboard } from '../context/KeyboardContext';
import { triggerHaptic } from '../utils/haptics';
import { matchGlideWord, GlidePoint } from '../utils/glideDictionary';

type KeyboardMode = 'letters' | 'symbols1' | 'symbols2' | 'emoji' | 'clipboard';
type ShiftState = 'off' | 'once' | 'caps';

const NUMBER_ROW = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const ALPHA_ROW_1 = ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'];
const ALPHA_ROW_2 = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'];
const ALPHA_ROW_3 = ['z', 'x', 'c', 'v', 'b', 'n', 'm'];

const SYM1_ROW_1 = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const SYM1_ROW_2 = ['@', '#', '$', '_', '&', '-', '+', '(', ')', '/'];
const SYM1_ROW_3 = ['*', '"', "'", ':', ';', '!', '?'];

const SYM2_ROW_1 = ['~', '`', '|', '•', '√', 'π', '÷', '×', '§', 'Δ'];
const SYM2_ROW_2 = ['£', '€', '¥', '^', '°', '=', '{', '}', '\\', '%'];
const SYM2_ROW_3 = ['©', '®', '™', '✓', '[', ']'];

const LONG_PRESS_MAP: Record<string, string[]> = {
  q: ['1', '%', '\\', '|'],
  w: ['2', '^', '~'],
  e: ['3', 'é', 'è', 'ê', 'ë', '€'],
  r: ['4', '®'],
  t: ['5', '™', '†'],
  y: ['6', 'ý', 'ÿ', '¥'],
  u: ['7', 'ú', 'ù', 'û', 'ü'],
  i: ['8', 'í', 'ì', 'î', 'ï'],
  o: ['9', 'ó', 'ò', 'ô', 'ö', 'õ', 'ø', '°'],
  p: ['0', '¶'],
  a: ['@', 'á', 'à', 'â', 'ä', 'ã', 'å', 'æ'],
  s: ['#', '$', 'ß', '§', 'ś', 'š'],
  d: ['$', 'ð'],
  f: ['_', 'ƒ'],
  g: ['&'],
  h: ['-', '–', '—'],
  j: ['+', '±'],
  k: ['(', '[', '{', '<'],
  l: [')', ']', '}', '>'],
  z: ['*', 'ž', 'ź', 'ż'],
  x: ['"', '×', '«', '»'],
  c: ["'", 'ç', '©', '¢'],
  v: [':', '✓'],
  b: [';', '•'],
  n: ['!', 'ñ', 'ń', '¡'],
  m: ['?', '¿', 'µ'],
  '1': ['¹', '½', '⅓', '¼', '⅛'],
  '2': ['²', '⅔'],
  '3': ['³', '¾', '⅜'],
  '4': ['⁴'],
  '5': ['⁵', '⅝'],
  '6': ['⁶'],
  '7': ['⁷', '⅞'],
  '8': ['⁸', '∞'],
  '9': ['⁹'],
  '0': ['⁰', '°', '∅'],
  '$': ['€', '£', '¥', '₦', '¢', '₹'],
  '-': ['–', '—', '_', '~'],
  '+': ['±', '×', '÷', '='],
  '?': ['¿', '‽'],
  '!': ['¡', '‼'],
  '&': ['§'],
  '%': ['‰'],
  "'": ['"', '‘', '’', '`'],
  '"': ['“', '”', '«', '»'],
  ',': [';', ':', "'", '"', '-', '_'],
  '.': ['?', '!', ',', ':', ';', '…', '/', '@', '#'],
};

const KEY_HINT_LABEL: Record<string, string> = {
  q: '1', w: '2', e: '3', r: '4', t: '5', y: '6', u: '7', i: '8', o: '9', p: '0',
  a: '@', s: '#', d: '$', f: '_', g: '&', h: '-', j: '+', k: '(', l: ')',
  z: '*', x: '"', c: "'", v: ':', b: ';', n: '!', m: '?',
};

const EMOJI_CATEGORIES: { id: string; label: string; emojis: string[] }[] = [
  {
    id: 'smileys',
    label: '😊',
    emojis: [
      '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂',
      '🙂', '🙃', '🫠', '😉', '😊', '😇', '🥰', '😍',
      '🤩', '😘', '😗', '☺️', '😚', '😙', '🥲', '😋',
      '😛', '😜', '🤪', '😝', '🤑', '🤗', '🤭', '🫢',
      '🫣', '🤫', '🤔', '🫡', '🤐', '🤨', '😐', '😑',
      '😶', '🫥', '😏', '😒', '🙄', '😬', '😮‍💨', '🤥',
      '😌', '😔', '😪', '🤤', '😴', '😷', '🤒', '🤕',
      '🤢', '🤮', '🤧', '🥵', '🥶', '🥴', '😵', '🤯',
      '🤠', '🥳', '🥸', '😎', '🤓', '🧐', '😕', '🫤',
      '😟', '🙁', '☹️', '😮', '😯', '😲', '😳', '🥺',
      '🥹', '😦', '😧', '😨', '😰', '😥', '😢', '😭',
      '😱', '😖', '😣', '😞', '😓', '😩', '😫', '🥱',
      '😤', '😡', '😠', '🤬', '😈', '👿', '💀', '☠️',
      '💩', '🤡', '👹', '👺', '👻', '👽', '👾', '🤖',
    ],
  },
  {
    id: 'gestures',
    label: '👍',
    emojis: [
      '👋', '🤚', '🖐️', '✋', '🖖', '🫱', '🫲', '🫳',
      '🫴', '👌', '🤌', '🤏', '✌️', '🤞', '🫰', '🤟',
      '🤘', '🤙', '👈', '👉', '👆', '🖕', '👇', '☝️',
      '🫵', '👍', '👎', '✊', '👊', '🤛', '🤜', '👏',
      '🙌', '🫶', '👐', '🤲', '🤝', '🙏', '✍️', '💅',
      '🤳', '💪', '🦾', '🦵', '🦶', '👂', '🦻', '👃',
      '🧠', '🫀', '🫁', '🦷', '🦴', '👀', '👁️', '👅',
      '👄', '🫦', '👶', '🧒', '👦', '👧', '🧑', '👨',
      '👩', '🧓', '👴', '👵', '👮', '🕵️', '💂', '👷',
      '🙋', '💁', '🙅', '🙆', '🙇', '🤦', '🤷', '🚶',
      '🏃', '💃', '🕺', '🧘', '🫂', '👤', '👥', '🗣️',
    ],
  },
  {
    id: 'hearts',
    label: '❤️',
    emojis: [
      '❤️', '🧡', '💛', '💚', '🩵', '💙', '💜', '🤎',
      '🖤', '🩶', '🤍', '🩷', '💔', '❤️‍🔥', '❤️‍🩹', '❣️',
      '💕', '💞', '💓', '💗', '💖', '💘', '💝', '💟',
      '♥️', '💋', '💌', '💐', '🌹', '🥀', '🌷', '🌸',
      '✨', '🌟', '💫', '⭐', '🔥', '💥', '💢', '💦',
      '💨', '🕳️', '💬', '👁️‍🗨️', '🗨️', '🗯️', '💭', '💤',
      '💯', '✅', '❌', '⭕', '❗', '❓', '‼️', '⁉️',
      '⚠️', '🚫', '♻️', '🔰', '♾️', '🔱', '⚜️', '💠',
    ],
  },
  {
    id: 'nature',
    label: '🌿',
    emojis: [
      '🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼',
      '🐻‍❄️', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵',
      '🙈', '🙉', '🙊', '🐒', '🐔', '🐧', '🐦', '🐤',
      '🦆', '🦅', '🦉', '🦇', '🐺', '🐗', '🐴', '🦄',
      '🐝', '🐛', '🦋', '🐌', '🐞', '🐜', '🦟', '🐢',
      '🐍', '🦎', '🦖', '🦕', '🐙', '🦑', '🦐', '🦀',
      '🐡', '🐠', '🐟', '🐬', '🐳', '🐋', '🦈', '🐊',
      '🌱', '🌿', '☘️', '🍀', '🎍', '🪴', '🎋', '🍃',
      '🍂', '🍁', '🌾', '🌺', '🌻', '🌼', '🌵', '🌲',
      '🌳', '🌴', '☀️', '🌤️', '⛅', '🌥️', '☁️', '🌦️',
      '🌧️', '⛈️', '🌩️', '❄️', '☃️', '🌬️', '🌈', '🌊',
      '🌙', '🌕', '🌍', '🌎', '🌏', '🪐', '☄️', '⚡',
    ],
  },
  {
    id: 'food',
    label: '🍕',
    emojis: [
      '🍏', '🍎', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇',
      '🍓', '🫐', '🍈', '🍒', '🍑', '🥭', '🍍', '🥥',
      '🥝', '🍅', '🍆', '🥑', '🥦', '🥬', '🥒', '🌶️',
      '🫑', '🌽', '🥕', '🫒', '🧄', '🧅', '🥔', '🍠',
      '🥐', '🥯', '🍞', '🥖', '🥨', '🧀', '🥚', '🍳',
      '🧈', '🥞', '🧇', '🥓', '🥩', '🍗', '🍖', '🌭',
      '🍔', '🍟', '🍕', '🫓', '🥪', '🥙', '🌮', '🌯',
      '🥗', '🥘', '🍝', '🍜', '🍲', '🍛', '🍣', '🍤',
      '🍦', '🍧', '🍨', '🍩', '🍪', '🎂', '🍰', '🧁',
      '🥧', '🍫', '🍬', '🍭', '☕', '🍵', '🧃', '🥤',
      '🧋', '🍺', '🍻', '🥂', '🍷', '🥃', '🍸', '🍾',
    ],
  },
  {
    id: 'travel',
    label: '✈️',
    emojis: [
      '🏠', '🏡', '🏢', '🏬', '🏥', '🏦', '🏨', '🏪',
      '🏫', '🏭', '🏰', '💒', '🗼', '🗽', '⛪', '🕌',
      '🚗', '🚕', '🚙', '🚌', '🚎', '🏎️', '🚓', '🚑',
      '🚒', '🚐', '🛻', '🚚', '🚛', '🚜', '🏍️', '🛵',
      '🚲', '🛴', '🚨', '🚔', '🚍', '🚘', '🚆', '🚇',
      '✈️', '🛫', '🛬', '🚀', '🛸', '🚁', '⛵', '🚤',
      '⚓', '🚧', '⛽', '🚦', '🛑', '🗺️', '🧭', '⛰️',
      '🏖️', '🏝️', '🏜️', '🏕️', '⚽', '🏀', '🏈', '⚾',
      '🎾', '🏐', '🏉', '🎱', '🏓', '🏸', '🥊', '🎯',
      '🎮', '🕹️', '🎲', '🧩', '🎨', '🎬', '🎤', '🎧',
      '🎼', '🎹', '🎸', '🥁', '🏆', '🥇', '🎖️', '🎫',
    ],
  },
  {
    id: 'objects',
    label: '🔑',
    emojis: [
      '🔒', '🔓', '🔏', '🔐', '🔑', '🗝️', '🚪', '🪟',
      '🛋️', '🪑', '🛏️', '🛁', '🚿', '💡', '🔦', '🕯️',
      '📱', '📲', '💻', '🖥️', '🖨️', '⌨️', '🖱️', '📷',
      '📸', '📹', '🎥', '📽️', '📞', '☎️', '📟', '📠',
      '📺', '📻', '🎙️', '⏰', '⏱️', '⏲️', '🕰️', '⌛',
      '🔋', '🪫', '🔌', '📡', '🧯', '🛠️', '🔧', '🔨',
      '⚒️', '🪛', '🔩', '⚙️', '🧲', '🪜', '🧰', '📦',
      '📫', '📪', '📬', '📩', '📧', '📝', '📄', '📃',
      '📑', '📊', '📈', '📉', '📅', '📆', '📎', '🖇️',
      '📌', '📍', '✂️', '🖊️', '🖋️', '✏️', '📁', '📂',
      '🔍', '🔎', '🔔', '🔕', '📢', '📣', '🎉', '🎊',
      '🎁', '🎈', '🪪', '🛡️', '💵', '💳', '🧾', '⚖️',
    ],
  },
];

interface LongPressState {
  keyId: string;
  options: string[];
  selectedIndex: number;
  anchorRect: DOMRect;
}

interface GlideSuggestionState {
  candidates: string[];
  insertedLength: number;
}

interface GboardKeyboardProps {
  preview?: boolean;
  onPreviewTextChange?: (nextText: string) => void;
  previewText?: string;
}

const isDarkColorValue = (cssColor: string): boolean => {
  const c = cssColor.trim();
  if (c.startsWith('#')) {
    const clean = c.slice(1);
    const full = clean.length === 3 ? clean.split('').map((x) => x + x).join('') : clean.slice(0, 6);
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    if (!isNaN(r) && !isNaN(g) && !isNaN(b)) {
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55;
    }
  }
  if (c.startsWith('rgba(') || c.startsWith('rgb(')) {
    const m = c.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (m) {
      const r = Number(m[1]);
      const g = Number(m[2]);
      const b = Number(m[3]);
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55;
    }
  }
  return c.includes('gradient');
};

export function GboardKeyboard({
  preview = false,
  onPreviewTextChange,
  previewText = '',
}: GboardKeyboardProps) {
  const {
    isOpen,
    actionType,
    showNumberRow,
    showKeyBorders,
    clipboardEnabled,
    emojiEnabled,
    glideEnabled,
    keyboardTheme,
    keyboardBgImageUrl,
    clipboardHistory,
    removeClipboardItem,
    clearClipboard,
    insertText: ctxInsertText,
    replaceRecentText: ctxReplaceRecentText,
    getCharBeforeCursor: ctxGetCharBeforeCursor,
    backspace: ctxBackspace,
    moveCursor: ctxMoveCursor,
    pressEnter: ctxPressEnter,
    closeKeyboard,
    syncSystemClipboard,
    setKeyboardHeight,
  } = useKeyboard();

  const boardRef = useRef<HTMLDivElement | null>(null);

  const [mode, setMode] = useState<KeyboardMode>('letters');
  const [shift, setShift] = useState<ShiftState>('off');
  const [emojiTab, setEmojiTab] = useState('smileys');
  const [previewKey, setPreviewKey] = useState<{ label: string; rect: DOMRect } | null>(null);
  const [longPress, setLongPress] = useState<LongPressState | null>(null);
  const [glideTrail, setGlideTrail] = useState<{ x: number; y: number }[]>([]);
  const [glideSuggestion, setGlideSuggestion] = useState<GlideSuggestionState | null>(null);
  const [isAppDark, setIsAppDark] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    const sync = () => setIsAppDark(document.documentElement.classList.contains('dark'));
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  const previewTextRef = useRef(previewText);
  useEffect(() => {
    previewTextRef.current = previewText;
  }, [previewText]);

  // Unified input handlers supporting both real inputs and Settings inline preview box
  const insertText = (txt: string) => {
    if (preview && onPreviewTextChange) {
      const next = previewTextRef.current + txt;
      previewTextRef.current = next;
      onPreviewTextChange(next);
      return;
    }
    ctxInsertText(txt);
  };

  const replaceRecentText = (oldLength: number, newText: string) => {
    if (preview && onPreviewTextChange) {
      const cur = previewTextRef.current;
      const next = cur.slice(0, Math.max(0, cur.length - oldLength)) + newText;
      previewTextRef.current = next;
      onPreviewTextChange(next);
      return;
    }
    ctxReplaceRecentText(oldLength, newText);
  };

  const getCharBeforeCursor = () => {
    if (preview) {
      const cur = previewTextRef.current;
      return cur.length > 0 ? cur.slice(-1) : '';
    }
    return ctxGetCharBeforeCursor();
  };

  const backspace = () => {
    if (preview && onPreviewTextChange) {
      const chars = Array.from(previewTextRef.current);
      chars.pop();
      const next = chars.join('');
      previewTextRef.current = next;
      onPreviewTextChange(next);
      return;
    }
    ctxBackspace();
  };

  const moveCursor = (delta: number) => {
    if (!preview) ctxMoveCursor(delta);
  };

  const pressEnter = () => {
    if (preview && onPreviewTextChange) {
      const next = previewTextRef.current + '\n';
      previewTextRef.current = next;
      onPreviewTextChange(next);
      return;
    }
    ctxPressEnter();
  };

  const lastShiftTapRef = useRef<number>(0);
  const backspaceTimerRef = useRef<number | null>(null);
  const backspaceIntervalRef = useRef<number | null>(null);
  const spaceDragStartXRef = useRef<number | null>(null);
  const spaceDidDragRef = useRef(false);

  // Long-press & glide refs
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStateRef = useRef<LongPressState | null>(null);
  const activeKeyMetaRef = useRef<{
    ch: string;
    label: string;
    pointerId: number;
    isLetter: boolean;
    startX: number;
    startY: number;
  } | null>(null);

  const letterAreaRef = useRef<HTMLDivElement | null>(null);
  const isGlidingRef = useRef(false);
  const glideCoordsRef = useRef<GlidePoint[]>([]);
  const hitLettersRef = useRef<string[]>([]);

  // Scroll-vs-tap guard refs for emoji & clipboard scrollable lists
  const scrollTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const didScrollTouchRef = useRef<boolean>(false);

  const clearBackspaceRepeat = () => {
    if (backspaceTimerRef.current !== null) {
      window.clearTimeout(backspaceTimerRef.current);
      backspaceTimerRef.current = null;
    }
    if (backspaceIntervalRef.current !== null) {
      window.clearInterval(backspaceIntervalRef.current);
      backspaceIntervalRef.current = null;
    }
  };

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const activeVisible = preview || isOpen;

  useEffect(() => {
    if (!activeVisible) {
      clearBackspaceRepeat();
      clearLongPressTimer();
      setPreviewKey(null);
      setLongPress(null);
      setGlideTrail([]);
      setGlideSuggestion(null);
      longPressStateRef.current = null;
      activeKeyMetaRef.current = null;
      isGlidingRef.current = false;
      setMode('letters');
    }
  }, [activeVisible]);

  // Measure actual keyboard height so disabling Number Row leaves zero dark empty gap
  useEffect(() => {
    if (preview) return;
    if (!isOpen) {
      setKeyboardHeight(0);
      return;
    }
    const el = boardRef.current;
    if (!el) return;

    const report = () => {
      setKeyboardHeight(Math.ceil(el.getBoundingClientRect().height));
    };
    report();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(report) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      setKeyboardHeight(0);
    };
  }, [preview, isOpen, showNumberRow, mode, setKeyboardHeight]);

  useEffect(() => {
    if (mode === 'clipboard' && !clipboardEnabled) {
      setMode('letters');
    }
    if (mode === 'emoji' && !emojiEnabled) {
      setMode('letters');
    }
  }, [mode, clipboardEnabled, emojiEnabled]);

  useEffect(() => {
    return () => {
      clearBackspaceRepeat();
      clearLongPressTimer();
    };
  }, []);

  const handleCharKey = (char: string) => {
    setGlideSuggestion(null);
    const out = mode === 'letters' && shift !== 'off' ? char.toUpperCase() : char;
    insertText(out);
    if (mode === 'letters' && shift === 'once') {
      setShift('off');
    }
  };

  const pushGlideSample = (clientX: number, clientY: number) => {
    const area = letterAreaRef.current;
    if (!area) return;
    const rect = area.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const px = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const py = Math.max(0, Math.min(rect.height, clientY - rect.top));
    const nx = (px / rect.width) * 10;
    const ny = (py / rect.height) * 3;

    glideCoordsRef.current.push({ x: nx, y: ny });
    setGlideTrail((prev) => [...prev.slice(-45), { x: px, y: py }]);

    const el = document.elementFromPoint(clientX, clientY);
    const btn = el?.closest('[data-letter-char]') as HTMLElement | null;
    const ch = btn?.dataset.letterChar;
    if (ch) {
      hitLettersRef.current.push(ch);
    }
  };

  const startKeyInteraction = (
    rawKey: string,
    displayLabel: string,
    e: React.PointerEvent<HTMLButtonElement>,
    isLetter = false
  ) => {
    e.preventDefault();
    triggerHaptic('light');
    clearLongPressTimer();

    const rect = e.currentTarget.getBoundingClientRect();
    setPreviewKey({ label: displayLabel, rect });
    activeKeyMetaRef.current = {
      ch: rawKey,
      label: displayLabel,
      pointerId: e.pointerId,
      isLetter,
      startX: e.clientX,
      startY: e.clientY,
    };

    isGlidingRef.current = false;
    glideCoordsRef.current = [];
    hitLettersRef.current = [];
    setGlideTrail([]);

    if (isLetter && mode === 'letters' && glideEnabled) {
      pushGlideSample(e.clientX, e.clientY);
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}

    const baseAlts = LONG_PRESS_MAP[rawKey.toLowerCase()];
    if (baseAlts && baseAlts.length > 0) {
      const options =
        mode === 'letters' && shift !== 'off'
          ? baseAlts.map((opt) => (/[a-z\u00e0-\u00ff]/.test(opt) ? opt.toUpperCase() : opt))
          : baseAlts;

      longPressTimerRef.current = window.setTimeout(() => {
        if (isGlidingRef.current) return;
        triggerHaptic('medium');
        const lp: LongPressState = {
          keyId: rawKey,
          options,
          selectedIndex: 0,
          anchorRect: rect,
        };
        longPressStateRef.current = lp;
        setLongPress(lp);
        setPreviewKey(null);
      }, 360);
    }
  };

  const moveKeyInteraction = (e: React.PointerEvent<HTMLButtonElement>) => {
    const lp = longPressStateRef.current;
    if (lp) {
      const optionWidth = 34;
      const totalWidth = lp.options.length * optionWidth + 12;
      const centerAnchor = lp.anchorRect.left + lp.anchorRect.width / 2;
      const clampedLeft = Math.max(8, Math.min(window.innerWidth - totalWidth - 8, centerAnchor - totalWidth / 2));
      const relX = e.clientX - (clampedLeft + 6);
      const idx = Math.max(0, Math.min(lp.options.length - 1, Math.floor(relX / optionWidth)));

      if (idx !== lp.selectedIndex) {
        const next = { ...lp, selectedIndex: idx };
        longPressStateRef.current = next;
        setLongPress(next);
      }
      return;
    }

    const meta = activeKeyMetaRef.current;
    if (!meta || !meta.isLetter || mode !== 'letters' || !glideEnabled) return;

    const moved = Math.hypot(e.clientX - meta.startX, e.clientY - meta.startY);
    if (!isGlidingRef.current && moved > 18) {
      isGlidingRef.current = true;
      clearLongPressTimer();
      setPreviewKey(null);
    }

    if (isGlidingRef.current) {
      pushGlideSample(e.clientX, e.clientY);
    }
  };

  const applyWordCasing = (word: string): string => {
    if (shift === 'caps') return word.toUpperCase();
    if (shift === 'once') return word.charAt(0).toUpperCase() + word.slice(1);
    return word;
  };

  const endKeyInteraction = (rawKey: string, isCancel = false) => {
    clearLongPressTimer();
    const lp = longPressStateRef.current;
    const meta = activeKeyMetaRef.current;
    const wasGliding = isGlidingRef.current;
    const coords = [...glideCoordsRef.current];
    const hitLetters = [...hitLettersRef.current];

    setPreviewKey(null);
    setLongPress(null);
    setGlideTrail([]);
    longPressStateRef.current = null;
    activeKeyMetaRef.current = null;
    isGlidingRef.current = false;
    glideCoordsRef.current = [];
    hitLettersRef.current = [];

    if (isCancel || !meta) return;

    if (wasGliding) {
      const matches = matchGlideWord(coords, hitLetters);
      if (matches.length > 0) {
        const cased = matches.map(applyWordCasing);
        const before = getCharBeforeCursor();
        const needsLeadingSpace = before !== '' && !/\s/.test(before);
        const insertStr = `${needsLeadingSpace ? ' ' : ''}${cased[0]} `;
        insertText(insertStr);
        setGlideSuggestion({
          candidates: cased,
          insertedLength: cased[0].length + 1, // word + trailing space
        });
        if (shift === 'once') {
          setShift('off');
        }
        triggerHaptic('medium');
      } else if (hitLetters.length > 0) {
        // Fallback: insert unique hit letters if short unknown glide
        const dedup: string[] = [];
        for (const c of hitLetters) {
          if (dedup[dedup.length - 1] !== c) dedup.push(c);
        }
        if (dedup.length >= 2) {
          const word = applyWordCasing(dedup.join(''));
          const before = getCharBeforeCursor();
          const needsLeadingSpace = before !== '' && !/\s/.test(before);
          insertText(`${needsLeadingSpace ? ' ' : ''}${word} `);
          if (shift === 'once') setShift('off');
        } else {
          handleCharKey(rawKey);
        }
      }
      return;
    }

    if (lp) {
      setGlideSuggestion(null);
      const chosen = lp.options[lp.selectedIndex] ?? lp.options[0];
      if (chosen) {
        insertText(chosen);
        if (mode === 'letters' && shift === 'once') {
          setShift('off');
        }
      }
      return;
    }

    handleCharKey(rawKey);
  };

  const handleShiftTap = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    triggerHaptic('light');
    const now = Date.now();
    if (now - lastShiftTapRef.current < 320) {
      setShift((prev) => (prev === 'caps' ? 'off' : 'caps'));
    } else {
      setShift((prev) => (prev === 'off' ? 'once' : 'off'));
    }
    lastShiftTapRef.current = now;
  };

  const handleBackspaceDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    triggerHaptic('light');
    setGlideSuggestion(null);
    backspace();
    clearBackspaceRepeat();
    backspaceTimerRef.current = window.setTimeout(() => {
      backspaceIntervalRef.current = window.setInterval(() => {
        backspace();
      }, 65);
    }, 360);
  };

  const handleSpaceDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    spaceDragStartXRef.current = e.clientX;
    spaceDidDragRef.current = false;
  };

  const handleSpaceMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (spaceDragStartXRef.current === null) return;
    const dx = e.clientX - spaceDragStartXRef.current;
    if (Math.abs(dx) >= 14) {
      spaceDidDragRef.current = true;
      moveCursor(dx > 0 ? 1 : -1);
      spaceDragStartXRef.current = e.clientX;
    }
  };

  const handleSpaceUp = () => {
    if (spaceDragStartXRef.current !== null && !spaceDidDragRef.current) {
      triggerHaptic('light');
      setGlideSuggestion(null);
      insertText(' ');
    }
    spaceDragStartXRef.current = null;
    spaceDidDragRef.current = false;
  };

  const openClipboard = async () => {
    triggerHaptic('light');
    if (mode === 'clipboard') {
      setMode('letters');
      return;
    }
    setMode('clipboard');
    if (!preview) {
      await syncSystemClipboard();
    }
  };

  const handleScrollAreaPointerDown = (e: React.PointerEvent) => {
    scrollTouchStartRef.current = { x: e.clientX, y: e.clientY };
    didScrollTouchRef.current = false;
  };

  const handleScrollAreaPointerMove = (e: React.PointerEvent) => {
    if (!scrollTouchStartRef.current || didScrollTouchRef.current) return;
    const dx = e.clientX - scrollTouchStartRef.current.x;
    const dy = e.clientY - scrollTouchStartRef.current.y;
    if (Math.hypot(dx, dy) > 8) {
      didScrollTouchRef.current = true;
    }
  };

  const resetScrollGuard = () => {
    window.setTimeout(() => {
      scrollTouchStartRef.current = null;
      didScrollTouchRef.current = false;
    }, 60);
  };

  // Resolve active theme tokens cleanly for light or dark mode
  const t = keyboardTheme;
  const boardBg = isAppDark && t.boardDarkBg ? t.boardDarkBg : t.boardBg;
  const keyBg = isAppDark && t.keyDarkBg ? t.keyDarkBg : t.keyBg;
  const specialKeyBg = isAppDark && t.specialKeyDarkBg ? t.specialKeyDarkBg : t.specialKeyBg;
  const accentBg = isAppDark && t.accentDarkBg ? t.accentDarkBg : t.accentBg;
  const accentText = isAppDark && t.accentDarkText ? t.accentDarkText : t.accentText;
  const keyText = isAppDark && t.keyDarkText ? t.keyDarkText : t.keyText;
  const mutedText = isAppDark && t.mutedDarkText ? t.mutedDarkText : t.mutedText;

  const isPhotoTheme = t.kind === 'image' && Boolean(keyboardBgImageUrl);
  const darkKeySurface = isPhotoTheme || isDarkColorValue(keyBg) || isDarkColorValue(boardBg);

  // 1px theme-adaptive key border: white border on dark theme/photo, dark border on light theme
  const keyBorderColor = showKeyBorders
    ? darkKeySurface
      ? 'rgba(255, 255, 255, 0.48)'
      : 'rgba(24, 24, 27, 0.36)'
    : 'transparent';

  const keyInlineStyle: React.CSSProperties = {
    backgroundColor: keyBg,
    color: keyText,
    border: `1px solid ${keyBorderColor}`,
  };

  const specialInlineStyle: React.CSSProperties = {
    backgroundColor: specialKeyBg,
    color: keyText,
    border: `1px solid ${keyBorderColor}`,
  };

  const accentInlineStyle: React.CSSProperties = {
    backgroundColor: accentBg,
    color: accentText,
    border: `1px solid ${keyBorderColor}`,
  };

  const numberKeyInlineStyle: React.CSSProperties = {
    backgroundColor: t.kind === 'default' ? (isAppDark ? '#2a2c30' : '#f7f8fa') : keyBg,
    color: keyText,
    border: `1px solid ${keyBorderColor}`,
  };

  const boardStyle: React.CSSProperties = isPhotoTheme
    ? {
        backgroundImage: `url("${keyboardBgImageUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }
    : boardBg.includes('gradient')
    ? { background: boardBg }
    : { backgroundColor: boardBg };

  const keyHeightClass = preview ? 'h-[38px]' : 'h-[44px]';
  const numHeightClass = preview ? 'h-[31px]' : 'h-[36px]';

  const renderCharKey = (ch: string, idx: number, isLetterRow = false, flexClass = 'flex-1') => {
    const label = mode === 'letters' && shift !== 'off' ? ch.toUpperCase() : ch;
    const hint = mode === 'letters' ? KEY_HINT_LABEL[ch] : undefined;
    return (
      <button
        key={`${ch}-${idx}`}
        type="button"
        tabIndex={-1}
        data-letter-char={isLetterRow && mode === 'letters' ? ch : undefined}
        onPointerDown={(e) => startKeyInteraction(ch, label, e, isLetterRow)}
        onPointerMove={moveKeyInteraction}
        onPointerUp={() => endKeyInteraction(ch, false)}
        onPointerCancel={() => endKeyInteraction(ch, true)}
        style={keyInlineStyle}
        className={`${flexClass} min-w-0 relative ${keyHeightClass} rounded-[7px] shadow-[0_1px_0_rgba(0,0,0,0.16)] active:brightness-90 font-normal ${preview ? 'text-[17px]' : 'text-[20px]'} flex items-center justify-center select-none touch-none transition-transform cursor-pointer`}
      >
        {hint && (
          <span
            style={{ color: mutedText }}
            className="absolute top-[2px] right-[4px] text-[9px] leading-none font-medium opacity-75 pointer-events-none"
          >
            {hint}
          </span>
        )}
        <span>{label}</span>
      </button>
    );
  };

  const ActionIcon =
    actionType === 'send' ? Send : actionType === 'search' ? Search : CornerDownLeft;

  const activeEmojis = EMOJI_CATEGORIES.find((c) => c.id === emojiTab)?.emojis || EMOJI_CATEGORIES[0].emojis;

  const longPressStyle = (() => {
    if (!longPress) return undefined;
    const optionWidth = 34;
    const totalWidth = longPress.options.length * optionWidth + 12;
    const centerAnchor = longPress.anchorRect.left + longPress.anchorRect.width / 2;
    const left = Math.max(8, Math.min(window.innerWidth - totalWidth - 8, centerAnchor - totalWidth / 2));
    return {
      left,
      top: longPress.anchorRect.top - 52,
      width: totalWidth,
    };
  })();

  const trailPolylinePoints = glideTrail.map((p) => `${p.x},${p.y}`).join(' ');

  const boardContent = (
    <div
      ref={preview ? undefined : boardRef}
      data-gboard-keyboard={preview ? undefined : 'true'}
      onMouseDown={(e) => {
        if (!preview) e.preventDefault();
      }}
      onPointerDown={(e) => {
        if (!preview) e.stopPropagation();
      }}
      style={boardStyle}
      className={
        preview
          ? 'relative w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-zinc-700 shadow-sm select-none'
          : isEmbeddedMobileApp()
            ? 'relative w-full mx-auto border-t border-black/10 dark:border-white/10 shadow-[0_-8px_28px_rgba(0,0,0,0.16)] dark:shadow-[0_-10px_32px_rgba(0,0,0,0.55)] pb-safe select-none overflow-hidden'
            : 'relative w-full max-w-[430px] mx-auto border-t sm:border-x border-black/10 dark:border-white/10 sm:rounded-t-3xl shadow-[0_-8px_28px_rgba(0,0,0,0.16)] dark:shadow-[0_-10px_32px_rgba(0,0,0,0.55)] pb-safe select-none overflow-hidden'
      }
    >
      {/* Dimming overlay when photo theme is used */}
      {isPhotoTheme && (t.overlayDim ?? 0.35) > 0 && (
        <div
          className="absolute inset-0 pointer-events-none bg-black"
          style={{ opacity: t.overlayDim ?? 0.35 }}
        />
      )}

      {/* Floating Gboard Key Preview Popup */}
      {previewKey && !longPress && (
        <div
          style={{
            left: previewKey.rect.left + previewKey.rect.width / 2,
            top: previewKey.rect.top - 54,
            backgroundColor: isAppDark ? '#3c4043' : '#ffffff',
            color: isAppDark ? '#ffffff' : '#1f1f1f',
          }}
          className="pointer-events-none fixed -translate-x-1/2 z-[210] w-12 h-12 rounded-xl shadow-xl border border-zinc-900/20 dark:border-white/30 flex items-center justify-center text-2xl font-medium"
        >
          {previewKey.label}
        </div>
      )}

      {/* Floating Gboard Long-Press Special Character Picker */}
      {longPress && longPressStyle && (
        <div
          style={{
            ...longPressStyle,
            backgroundColor: isAppDark ? '#3c4043' : '#ffffff',
          }}
          className="pointer-events-none fixed z-[215] h-12 px-1.5 rounded-xl shadow-2xl border border-zinc-900/25 dark:border-white/35 flex items-center justify-center"
        >
          {longPress.options.map((opt, idx) => {
            const selected = idx === longPress.selectedIndex;
            return (
              <span
                key={`${opt}-${idx}`}
                style={selected ? { backgroundColor: accentBg, color: accentText } : { color: isAppDark ? '#e3e3e3' : '#1f1f1f' }}
                className="w-[34px] h-9 rounded-lg text-[19px] font-medium flex items-center justify-center transition-colors"
              >
                {opt}
              </span>
            );
          })}
        </div>
      )}

      {/* Top Gboard Toolbar */}
      <div className="relative z-10 flex items-center justify-between gap-1 px-2 h-10 border-b border-black/8 dark:border-white/10">
        <div className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto no-scrollbar">
          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => {
              e.preventDefault();
              setMode((prev) => (prev === 'letters' ? 'symbols1' : 'letters'));
              triggerHaptic('light');
            }}
            style={
              mode === 'symbols1' || mode === 'symbols2'
                ? { backgroundColor: accentBg, color: accentText }
                : { color: keyText }
            }
            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/10"
            title="Symbols"
            aria-label="Toggle symbols"
          >
            <Grid2x2 size={17} />
          </button>

          {clipboardEnabled && (
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.preventDefault();
                openClipboard();
              }}
              style={
                mode === 'clipboard'
                  ? { backgroundColor: accentBg, color: accentText }
                  : { color: keyText }
              }
              className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/10"
              title="Clipboard"
              aria-label="Open clipboard"
            >
              <ClipboardList size={17} />
            </button>
          )}

          {emojiEnabled && (
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.preventDefault();
                triggerHaptic('light');
                setMode((prev) => (prev === 'emoji' ? 'letters' : 'emoji'));
              }}
              style={
                mode === 'emoji'
                  ? { backgroundColor: accentBg, color: accentText }
                  : { color: keyText }
              }
              className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/10"
              title="Emoji"
              aria-label="Open emoji keyboard"
            >
              <Smile size={17} />
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => {
              e.preventDefault();
              triggerHaptic('light');
              if (!preview) {
                closeKeyboard();
                window.dispatchEvent(new CustomEvent('open_keyboard_settings'));
              }
            }}
            style={{ color: keyText }}
            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/10"
            title="Keyboard settings"
            aria-label="Keyboard settings"
          >
            <Settings size={17} />
          </button>

          {/* Glide Word Alternatives Strip (appears right after a glide stroke) */}
          {glideSuggestion && glideSuggestion.candidates.length > 0 && (
            <div className="flex items-center gap-1 ml-1 pl-2 border-l border-black/15 dark:border-white/15 overflow-x-auto no-scrollbar">
              {glideSuggestion.candidates.map((cand, idx) => (
                <button
                  key={`${cand}-${idx}`}
                  type="button"
                  tabIndex={-1}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    triggerHaptic('light');
                    replaceRecentText(glideSuggestion.insertedLength, `${cand} `);
                    setGlideSuggestion({
                      candidates: glideSuggestion.candidates,
                      insertedLength: cand.length + 1,
                    });
                  }}
                  style={
                    idx === 0
                      ? { backgroundColor: accentBg, color: accentText }
                      : { backgroundColor: keyBg, color: keyText }
                  }
                  className="px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer shadow-xs"
                >
                  {cand}
                </button>
              ))}
            </div>
          )}
        </div>

        {!preview && (
          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => {
              e.preventDefault();
              triggerHaptic('light');
              closeKeyboard();
            }}
            style={{ color: keyText }}
            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            title="Hide keyboard"
            aria-label="Hide keyboard"
          >
            <ChevronDown size={19} />
          </button>
        )}
      </div>

      {/* Clipboard Panel */}
      {mode === 'clipboard' && clipboardEnabled ? (
        <div className={`${preview ? 'h-[210px]' : 'h-[246px]'} relative z-10 flex flex-col px-2.5 pt-2 pb-1.5 overflow-hidden`}>
          <div className="flex items-center justify-between px-1 pb-2 shrink-0">
            <span style={{ color: keyText }} className="text-xs font-semibold">
              Clipboard
            </span>
            <div className="flex items-center gap-2">
              {clipboardHistory.length > 0 && (
                <button
                  type="button"
                  tabIndex={-1}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    triggerHaptic('light');
                    clearClipboard();
                  }}
                  className="text-[11px] font-semibold text-rose-500 hover:underline cursor-pointer"
                >
                  Clear all
                </button>
              )}
              <button
                type="button"
                tabIndex={-1}
                onPointerDown={(e) => {
                  e.preventDefault();
                  setMode('letters');
                }}
                style={{ color: keyText }}
                className="p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                aria-label="Close clipboard"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {clipboardHistory.length === 0 ? (
            <div style={{ color: mutedText }} className="flex-1 flex flex-col items-center justify-center text-center text-xs gap-1.5">
              <ClipboardList size={28} className="opacity-50" />
              <p>Copied text will appear here for quick pasting.</p>
            </div>
          ) : (
            <div
              onPointerDown={handleScrollAreaPointerDown}
              onPointerMove={handleScrollAreaPointerMove}
              onPointerUp={resetScrollGuard}
              onPointerCancel={resetScrollGuard}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y grid grid-cols-2 auto-rows-max content-start gap-2 pb-2"
            >
              {clipboardHistory.map((item, idx) => (
                <div
                  key={`${item.slice(0, 12)}-${idx}`}
                  style={keyInlineStyle}
                  className="relative group rounded-xl p-2.5 flex items-start justify-between gap-2 text-left shadow-sm"
                >
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      if (didScrollTouchRef.current) return;
                      triggerHaptic('light');
                      insertText(item);
                      setMode('letters');
                    }}
                    style={{ color: keyText }}
                    className="flex-1 min-w-0 text-left text-xs line-clamp-3 break-words cursor-pointer"
                  >
                    {item}
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (didScrollTouchRef.current) return;
                      triggerHaptic('light');
                      removeClipboardItem(idx);
                    }}
                    style={{ color: mutedText }}
                    className="p-1 rounded-md hover:text-rose-500 shrink-0 cursor-pointer"
                    aria-label="Delete clip"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : mode === 'emoji' && emojiEnabled ? (
        /* Emoji Panel */
        <div className={`${preview ? 'h-[210px]' : 'h-[246px]'} relative z-10 flex flex-col px-2 pt-1.5 pb-1.5 overflow-hidden`}>
          <div
            onPointerDown={handleScrollAreaPointerDown}
            onPointerMove={handleScrollAreaPointerMove}
            onPointerUp={resetScrollGuard}
            onPointerCancel={resetScrollGuard}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y grid grid-cols-8 auto-rows-max content-start gap-1 pb-2"
          >
            {activeEmojis.map((emoji, idx) => (
              <button
                key={`${emojiTab}-${idx}`}
                type="button"
                tabIndex={-1}
                onClick={() => {
                  if (didScrollTouchRef.current) return;
                  triggerHaptic('light');
                  insertText(emoji);
                }}
                className="h-10 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 text-[24px] flex items-center justify-center cursor-pointer"
              >
                {emoji}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-black/10 dark:border-white/10 px-1 shrink-0">
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.preventDefault();
                setMode('letters');
              }}
              style={specialInlineStyle}
              className="px-3 h-9 rounded-full text-xs font-semibold cursor-pointer shrink-0"
            >
              ABC
            </button>
            <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar min-w-0">
              {EMOJI_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  tabIndex={-1}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    triggerHaptic('light');
                    setEmojiTab(cat.id);
                  }}
                  style={emojiTab === cat.id ? { backgroundColor: accentBg } : undefined}
                  className="w-8 h-8 rounded-full text-base flex items-center justify-center cursor-pointer transition-colors shrink-0 hover:bg-black/5 dark:hover:bg-white/10"
                >
                  {cat.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={handleBackspaceDown}
              onPointerUp={clearBackspaceRepeat}
              onPointerLeave={clearBackspaceRepeat}
              onPointerCancel={clearBackspaceRepeat}
              style={specialInlineStyle}
              className="w-10 h-9 rounded-full flex items-center justify-center cursor-pointer shrink-0"
              aria-label="Backspace"
            >
              <Delete size={17} />
            </button>
          </div>
        </div>
      ) : (
        /* Main Keys Area (Letters / Symbols) */
        <div className={`relative z-10 flex flex-col ${preview ? 'gap-[5px] px-1.5 pt-1.5 pb-1.5' : 'gap-[7px] px-1.5 pt-2 pb-2'} max-w-2xl mx-auto`}>
          {/* Row 0: Dedicated Number Row */}
          {mode === 'letters' && showNumberRow && (
            <div className="flex items-center gap-[5px]">
              {NUMBER_ROW.map((num, idx) => (
                <button
                  key={num}
                  type="button"
                  tabIndex={-1}
                  onPointerDown={(e) => startKeyInteraction(num, num, e, false)}
                  onPointerMove={moveKeyInteraction}
                  onPointerUp={() => endKeyInteraction(num, false)}
                  onPointerCancel={() => endKeyInteraction(num, true)}
                  style={numberKeyInlineStyle}
                  className={`flex-1 min-w-0 ${numHeightClass} rounded-[7px] shadow-[0_1px_0_rgba(0,0,0,0.12)] active:brightness-90 ${preview ? 'text-[13px]' : 'text-[15px]'} font-medium flex items-center justify-center select-none touch-none cursor-pointer`}
                  data-idx={idx}
                >
                  {num}
                </button>
              ))}
            </div>
          )}

          {/* Letter/Symbol Grid Wrapper with Glide Typing SVG Trail Overlay */}
          <div ref={letterAreaRef} className={`relative flex flex-col ${preview ? 'gap-[5px]' : 'gap-[7px]'}`}>
            {glideTrail.length >= 2 && (
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none z-30 overflow-visible"
              >
                <polyline
                  points={trailPolylinePoints}
                  fill="none"
                  stroke={accentBg}
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.72"
                />
                <polyline
                  points={trailPolylinePoints}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.9"
                />
              </svg>
            )}

            {/* Row 1 */}
            <div className="flex items-center gap-[5px]">
              {(mode === 'letters' ? ALPHA_ROW_1 : mode === 'symbols1' ? SYM1_ROW_1 : SYM2_ROW_1).map((ch, idx) =>
                renderCharKey(ch, idx, mode === 'letters')
              )}
            </div>

            {/* Row 2 */}
            <div className={`flex items-center gap-[5px] ${mode === 'letters' ? 'px-[5%]' : ''}`}>
              {(mode === 'letters' ? ALPHA_ROW_2 : mode === 'symbols1' ? SYM1_ROW_2 : SYM2_ROW_2).map((ch, idx) =>
                renderCharKey(ch, idx, mode === 'letters')
              )}
            </div>

            {/* Row 3 */}
            <div className="flex items-center gap-[5px]">
              {mode === 'letters' ? (
                <button
                  type="button"
                  tabIndex={-1}
                  onPointerDown={handleShiftTap}
                  style={shift !== 'off' ? accentInlineStyle : specialInlineStyle}
                  className={`w-[13.5%] min-w-[40px] ${keyHeightClass} rounded-[7px] shadow-[0_1px_0_rgba(0,0,0,0.16)] flex items-center justify-center select-none touch-none transition-colors cursor-pointer`}
                  aria-label="Shift"
                  title="Shift (double-tap for Caps Lock)"
                >
                  <ArrowBigUp
                    size={preview ? 18 : 20}
                    className={shift === 'caps' ? 'fill-current underline' : shift === 'once' ? 'fill-current' : ''}
                  />
                </button>
              ) : (
                <button
                  type="button"
                  tabIndex={-1}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    triggerHaptic('light');
                    setMode((prev) => (prev === 'symbols1' ? 'symbols2' : 'symbols1'));
                  }}
                  style={specialInlineStyle}
                  className={`w-[14%] min-w-[44px] ${keyHeightClass} rounded-[7px] shadow-[0_1px_0_rgba(0,0,0,0.16)] text-[13px] font-medium flex items-center justify-center select-none touch-none cursor-pointer`}
                >
                  {mode === 'symbols1' ? '=\\<' : '?123'}
                </button>
              )}

              {(mode === 'letters' ? ALPHA_ROW_3 : mode === 'symbols1' ? SYM1_ROW_3 : SYM2_ROW_3).map((ch, idx) =>
                renderCharKey(ch, idx, mode === 'letters')
              )}

              <button
                type="button"
                tabIndex={-1}
                onPointerDown={handleBackspaceDown}
                onPointerUp={clearBackspaceRepeat}
                onPointerLeave={clearBackspaceRepeat}
                onPointerCancel={clearBackspaceRepeat}
                style={specialInlineStyle}
                className={`w-[13.5%] min-w-[40px] ${keyHeightClass} rounded-[7px] shadow-[0_1px_0_rgba(0,0,0,0.16)] flex items-center justify-center select-none touch-none cursor-pointer`}
                aria-label="Backspace"
              >
                <Delete size={preview ? 17 : 19} />
              </button>
            </div>
          </div>

          {/* Row 4: Bottom Gboard Control Row */}
          <div className="flex items-center gap-[5px]">
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.preventDefault();
                triggerHaptic('light');
                setMode((prev) => (prev === 'letters' ? 'symbols1' : 'letters'));
              }}
              style={specialInlineStyle}
              className={`w-[14.5%] min-w-[46px] ${keyHeightClass} rounded-full shadow-[0_1px_0_rgba(0,0,0,0.16)] text-[13px] font-medium flex items-center justify-center select-none touch-none cursor-pointer`}
            >
              {mode === 'letters' ? '?123' : 'ABC'}
            </button>

            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => startKeyInteraction(',', ',', e, false)}
              onPointerMove={moveKeyInteraction}
              onPointerUp={() => endKeyInteraction(',', false)}
              onPointerCancel={() => endKeyInteraction(',', true)}
              style={specialInlineStyle}
              className={`w-[10%] min-w-[32px] ${keyHeightClass} rounded-[7px] text-lg flex items-center justify-center select-none touch-none cursor-pointer`}
            >
              ,
            </button>

            {emojiEnabled && (
              <button
                type="button"
                tabIndex={-1}
                onPointerDown={(e) => {
                  e.preventDefault();
                  triggerHaptic('light');
                  setMode('emoji');
                }}
                style={specialInlineStyle}
                className={`w-[10%] min-w-[32px] ${keyHeightClass} rounded-[7px] flex items-center justify-center cursor-pointer`}
                aria-label="Emoji"
              >
                <Smile size={17} />
              </button>
            )}

            <button
              type="button"
              tabIndex={-1}
              onPointerDown={handleSpaceDown}
              onPointerMove={handleSpaceMove}
              onPointerUp={handleSpaceUp}
              onPointerLeave={handleSpaceUp}
              onPointerCancel={handleSpaceUp}
              style={{ ...keyInlineStyle, color: mutedText }}
              className={`flex-1 ${keyHeightClass} rounded-[7px] shadow-[0_1px_0_rgba(0,0,0,0.16)] active:brightness-90 text-[12px] font-medium flex items-center justify-center select-none touch-none cursor-pointer`}
              aria-label="Space"
            >
              {glideEnabled ? 'English · Glide' : 'English'}
            </button>

            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => startKeyInteraction('.', '.', e, false)}
              onPointerMove={moveKeyInteraction}
              onPointerUp={() => endKeyInteraction('.', false)}
              onPointerCancel={() => endKeyInteraction('.', true)}
              style={specialInlineStyle}
              className={`relative w-[10%] min-w-[32px] ${keyHeightClass} rounded-[7px] text-lg flex items-center justify-center select-none touch-none cursor-pointer`}
            >
              <span
                style={{ color: mutedText }}
                className="absolute top-[2px] right-[4px] text-[8px] leading-none font-medium opacity-75 pointer-events-none"
              >
                ?
              </span>
              <span>.</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.preventDefault();
                triggerHaptic('medium');
                setGlideSuggestion(null);
                pressEnter();
              }}
              style={accentInlineStyle}
              className={`w-[14.5%] min-w-[46px] ${keyHeightClass} rounded-full shadow-[0_1px_2px_rgba(0,0,0,0.2)] active:scale-95 flex items-center justify-center transition-transform cursor-pointer`}
              aria-label={actionType === 'send' ? 'Send' : actionType === 'search' ? 'Search' : 'Enter'}
            >
              <ActionIcon size={18} />
            </button>
          </div>
        </div>
      )}
    </div>
  );

  if (preview) {
    return boardContent;
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', damping: 32, stiffness: 360 }}
          className="fixed left-0 right-0 bottom-0 z-[200] flex justify-center pointer-events-auto"
        >
          {boardContent}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

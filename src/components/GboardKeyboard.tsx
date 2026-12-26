import React, { useState, useRef, useEffect } from 'react';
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
} from 'lucide-react';
import { useKeyboard } from '../context/KeyboardContext';
import { triggerHaptic } from '../utils/haptics';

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

const EMOJI_CATEGORIES: { id: string; label: string; emojis: string[] }[] = [
  {
    id: 'smileys',
    label: '😊',
    emojis: [
      '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂',
      '🙂', '😉', '😊', '😇', '🥰', '😍', '🤩', '😘',
      '😋', '😛', '😜', '🤪', '😝', '🤑', '🤗', '🤭',
      '🤫', '🤔', '🤐', '🤨', '😐', '😑', '😶', '😏',
      '😒', '🙄', '😬', '😌', '😔', '😪', '😴', '😷',
      '😎', '🤓', '🧐', '😕', '😟', '😮', '😲', '😳',
      '🥺', '😢', '😭', '😱', '😤', '😡', '🤬', '🥳',
    ],
  },
  {
    id: 'gestures',
    label: '👍',
    emojis: [
      '👍', '👎', '👌', '🤌', '✌️', '🤞', '🤟', '🤘',
      '🤙', '👈', '👉', '👆', '👇', '☝️', '👋', '🤚',
      '🖐️', '✋', '👏', '🙌', '👐', '🤲', '🤝', '🙏',
      '💪', '✍️', '🫶', '❤️', '🧡', '💛', '💚', '💙',
      '💜', '🖤', '🤍', '💔', '❣️', '💕', '💖', '🔥',
    ],
  },
  {
    id: 'objects',
    label: '🏠',
    emojis: [
      '🏠', '🔒', '🔓', '🔑', '🚪', '📹', '📷', '🔔',
      '🔕', '🚨', '⚠️', '✅', '❌', '❓', '❗', '⭐',
      '⚡', '💡', '📱', '💻', '⌚', '🔋', '📶', '📍',
      '🕒', '📅', '📝', '📎', '📁', '🎉', '🎊', '☕',
    ],
  },
];

const QUICK_SUGGESTIONS = ['Okay', 'Yes', 'Thanks', 'On my way', 'Hold on'];

export function GboardKeyboard() {
  const {
    isOpen,
    actionType,
    clipboardHistory,
    removeClipboardItem,
    clearClipboard,
    insertText,
    backspace,
    moveCursor,
    pressEnter,
    closeKeyboard,
    syncSystemClipboard,
  } = useKeyboard();

  const [mode, setMode] = useState<KeyboardMode>('letters');
  const [shift, setShift] = useState<ShiftState>('off');
  const [emojiTab, setEmojiTab] = useState('smileys');
  const [previewKey, setPreviewKey] = useState<{ label: string; rect: DOMRect } | null>(null);

  const lastShiftTapRef = useRef<number>(0);
  const backspaceTimerRef = useRef<number | null>(null);
  const backspaceIntervalRef = useRef<number | null>(null);
  const spaceDragStartXRef = useRef<number | null>(null);
  const spaceDidDragRef = useRef(false);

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

  useEffect(() => {
    if (!isOpen) {
      clearBackspaceRepeat();
      setPreviewKey(null);
      setMode('letters');
    }
  }, [isOpen]);

  useEffect(() => {
    return () => clearBackspaceRepeat();
  }, []);

  const handleKeyDownVisual = (label: string, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    triggerHaptic('light');
    const rect = e.currentTarget.getBoundingClientRect();
    setPreviewKey({ label, rect });
  };

  const clearKeyVisual = () => {
    setPreviewKey(null);
  };

  const handleCharKey = (char: string) => {
    const out = mode === 'letters' && shift !== 'off' ? char.toUpperCase() : char;
    insertText(out);
    if (mode === 'letters' && shift === 'once') {
      setShift('off');
    }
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
    await syncSystemClipboard();
  };

  const keyBaseClass =
    'h-[44px] rounded-[7px] bg-white dark:bg-[#323438] text-[#1f1f1f] dark:text-[#e3e3e3] shadow-[0_1px_0_rgba(0,0,0,0.16)] dark:shadow-[0_1px_0_rgba(0,0,0,0.45)] active:bg-[#dce3ec] dark:active:bg-[#494c52] font-normal text-[20px] flex items-center justify-center select-none touch-none transition-colors cursor-pointer';

  const specialKeyClass =
    'h-[44px] rounded-[7px] bg-[#d3dbe6] dark:bg-[#44474e] text-[#1f1f1f] dark:text-[#e3e3e3] shadow-[0_1px_0_rgba(0,0,0,0.16)] dark:shadow-[0_1px_0_rgba(0,0,0,0.45)] active:bg-[#bcc8d9] dark:active:bg-[#565a63] text-[13px] font-medium flex items-center justify-center select-none touch-none transition-colors cursor-pointer';

  const renderCharKey = (ch: string, idx: number, flexClass = 'flex-1') => {
    const label = mode === 'letters' && shift !== 'off' ? ch.toUpperCase() : ch;
    return (
      <button
        key={`${ch}-${idx}`}
        type="button"
        onPointerDown={(e) => {
          handleKeyDownVisual(label, e);
          handleCharKey(ch);
        }}
        onPointerUp={clearKeyVisual}
        onPointerLeave={clearKeyVisual}
        onPointerCancel={clearKeyVisual}
        className={`${flexClass} min-w-0 ${keyBaseClass}`}
      >
        {label}
      </button>
    );
  };

  const ActionIcon =
    actionType === 'send' ? Send : actionType === 'search' ? Search : CornerDownLeft;

  const activeEmojis = EMOJI_CATEGORIES.find((c) => c.id === emojiTab)?.emojis || EMOJI_CATEGORIES[0].emojis;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          data-gboard-keyboard="true"
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', damping: 32, stiffness: 360 }}
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed left-0 right-0 bottom-0 z-[200] w-full max-w-[430px] mx-auto bg-[#eceff4] dark:bg-[#1f2024] border-t sm:border-x border-black/10 dark:border-white/10 sm:rounded-t-3xl shadow-[0_-8px_28px_rgba(0,0,0,0.16)] dark:shadow-[0_-10px_32px_rgba(0,0,0,0.55)] pb-safe select-none"
        >
          {/* Floating Gboard Key Preview Popup */}
          {previewKey && (
            <div
              style={{
                left: previewKey.rect.left + previewKey.rect.width / 2,
                top: previewKey.rect.top - 54,
              }}
              className="pointer-events-none fixed -translate-x-1/2 z-[210] w-12 h-12 rounded-xl bg-white dark:bg-[#3c4043] text-[#1f1f1f] dark:text-white shadow-xl border border-black/10 dark:border-white/15 flex items-center justify-center text-2xl font-medium"
            >
              {previewKey.label}
            </div>
          )}

          {/* Top Gboard Toolbar & Suggestion Strip */}
          <div className="flex items-center gap-1 px-2 h-11 border-b border-black/5 dark:border-white/5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                setMode((prev) => (prev === 'letters' ? 'symbols1' : 'letters'));
                triggerHaptic('light');
              }}
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                mode === 'symbols1' || mode === 'symbols2'
                  ? 'bg-[#c2e7ff] text-[#001d35] dark:bg-[#004a77] dark:text-[#c2e7ff]'
                  : 'text-[#444746] dark:text-[#c4c7c5] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
              title="Symbols"
              aria-label="Toggle symbols"
            >
              <Grid2x2 size={18} />
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                openClipboard();
              }}
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                mode === 'clipboard'
                  ? 'bg-[#c2e7ff] text-[#001d35] dark:bg-[#004a77] dark:text-[#c2e7ff]'
                  : 'text-[#444746] dark:text-[#c4c7c5] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
              title="Clipboard"
              aria-label="Open clipboard"
            >
              <ClipboardList size={18} />
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                triggerHaptic('light');
                setMode((prev) => (prev === 'emoji' ? 'letters' : 'emoji'));
              }}
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                mode === 'emoji'
                  ? 'bg-[#c2e7ff] text-[#001d35] dark:bg-[#004a77] dark:text-[#c2e7ff]'
                  : 'text-[#444746] dark:text-[#c4c7c5] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
              title="Emoji"
              aria-label="Open emoji keyboard"
            >
              <Smile size={18} />
            </button>

            <div className="h-5 w-px bg-black/10 dark:bg-white/10 mx-1 shrink-0" />

            {/* Quick paste / suggestion strip */}
            <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0">
              {clipboardHistory.length > 0 && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    triggerHaptic('light');
                    insertText(clipboardHistory[0]);
                  }}
                  className="px-2.5 py-1 rounded-full bg-white dark:bg-[#323438] text-[#1f1f1f] dark:text-[#e3e3e3] text-xs font-medium border border-black/8 dark:border-white/10 max-w-[140px] truncate shrink-0 cursor-pointer flex items-center gap-1"
                  title="Paste latest copied text"
                >
                  <ClipboardList size={12} className="text-[#1a73e8] dark:text-[#8ab4f8] shrink-0" />
                  <span className="truncate">{clipboardHistory[0]}</span>
                </button>
              )}
              {QUICK_SUGGESTIONS.map((word) => (
                <button
                  key={word}
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    triggerHaptic('light');
                    insertText(`${word} `);
                  }}
                  className="px-2.5 py-1 rounded-full text-xs font-medium text-[#444746] dark:text-[#c4c7c5] hover:bg-black/5 dark:hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {word}
                </button>
              ))}
            </div>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                triggerHaptic('light');
                closeKeyboard();
              }}
              className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-[#444746] dark:text-[#c4c7c5] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              title="Hide keyboard"
              aria-label="Hide keyboard"
            >
              <ChevronDown size={20} />
            </button>
          </div>

          {/* Clipboard Panel */}
          {mode === 'clipboard' ? (
            <div className="h-[246px] flex flex-col px-2.5 pt-2 pb-1.5">
              <div className="flex items-center justify-between px-1 pb-2">
                <span className="text-xs font-semibold text-[#444746] dark:text-[#c4c7c5]">
                  Clipboard
                </span>
                <div className="flex items-center gap-2">
                  {clipboardHistory.length > 0 && (
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        triggerHaptic('light');
                        clearClipboard();
                      }}
                      className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      Clear all
                    </button>
                  )}
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setMode('letters');
                    }}
                    className="p-1 rounded-full text-[#444746] dark:text-[#c4c7c5] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                    aria-label="Close clipboard"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {clipboardHistory.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center text-xs text-[#5f6368] dark:text-[#9aa0a6] gap-1.5">
                  <ClipboardList size={28} className="opacity-50" />
                  <p>Copied text will appear here for quick pasting.</p>
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto grid grid-cols-2 gap-2 pb-1">
                  {clipboardHistory.map((item, idx) => (
                    <div
                      key={`${item.slice(0, 12)}-${idx}`}
                      className="relative group bg-white dark:bg-[#323438] rounded-xl border border-black/8 dark:border-white/10 p-2.5 flex items-start justify-between gap-2 text-left shadow-sm"
                    >
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          triggerHaptic('light');
                          insertText(item);
                          setMode('letters');
                        }}
                        className="flex-1 min-w-0 text-left text-xs text-[#1f1f1f] dark:text-[#e3e3e3] line-clamp-3 break-words cursor-pointer"
                      >
                        {item}
                      </button>
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          triggerHaptic('light');
                          removeClipboardItem(idx);
                        }}
                        className="p-1 rounded-md text-[#5f6368] hover:text-rose-500 dark:text-[#9aa0a6] dark:hover:text-rose-400 shrink-0 cursor-pointer"
                        aria-label="Delete clip"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : mode === 'emoji' ? (
            /* Emoji Panel */
            <div className="h-[246px] flex flex-col px-2 pt-1.5 pb-1.5">
              <div className="flex-1 overflow-y-auto grid grid-cols-8 gap-1 pb-2">
                {activeEmojis.map((emoji, idx) => (
                  <button
                    key={`${emoji}-${idx}`}
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      triggerHaptic('light');
                      insertText(emoji);
                    }}
                    className="h-10 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 text-[24px] flex items-center justify-center cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between pt-1.5 border-t border-black/5 dark:border-white/5 px-1">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setMode('letters');
                  }}
                  className="px-3 h-9 rounded-full bg-[#d3dbe6] dark:bg-[#44474e] text-[#1f1f1f] dark:text-[#e3e3e3] text-xs font-semibold cursor-pointer"
                >
                  ABC
                </button>
                <div className="flex items-center gap-1">
                  {EMOJI_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        triggerHaptic('light');
                        setEmojiTab(cat.id);
                      }}
                      className={`w-9 h-9 rounded-full text-lg flex items-center justify-center cursor-pointer transition-colors ${
                        emojiTab === cat.id
                          ? 'bg-[#c2e7ff] dark:bg-[#004a77]'
                          : 'hover:bg-black/5 dark:hover:bg-white/10'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onPointerDown={handleBackspaceDown}
                  onPointerUp={clearBackspaceRepeat}
                  onPointerLeave={clearBackspaceRepeat}
                  onPointerCancel={clearBackspaceRepeat}
                  className="w-11 h-9 rounded-full bg-[#d3dbe6] dark:bg-[#44474e] text-[#1f1f1f] dark:text-[#e3e3e3] flex items-center justify-center cursor-pointer"
                  aria-label="Backspace"
                >
                  <Delete size={18} />
                </button>
              </div>
            </div>
          ) : (
            /* Main Keys Area (Letters / Symbols) */
            <div className="flex flex-col gap-[7px] px-1.5 pt-2 pb-2 max-w-2xl mx-auto">
              {/* Row 0: Dedicated Number Row (Gboard style) */}
              {mode === 'letters' && (
                <div className="flex items-center gap-[5px]">
                  {NUMBER_ROW.map((num, idx) => (
                    <button
                      key={num}
                      type="button"
                      onPointerDown={(e) => {
                        handleKeyDownVisual(num, e);
                        insertText(num);
                      }}
                      onPointerUp={clearKeyVisual}
                      onPointerLeave={clearKeyVisual}
                      onPointerCancel={clearKeyVisual}
                      className="flex-1 min-w-0 h-[36px] rounded-[7px] bg-white/85 dark:bg-[#2a2c30] text-[#3c4043] dark:text-[#dadce0] shadow-[0_1px_0_rgba(0,0,0,0.12)] dark:shadow-[0_1px_0_rgba(0,0,0,0.35)] active:bg-[#dce3ec] dark:active:bg-[#494c52] text-[15px] font-medium flex items-center justify-center select-none touch-none cursor-pointer"
                      data-idx={idx}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              )}

              {/* Row 1 */}
              <div className="flex items-center gap-[5px]">
                {(mode === 'letters' ? ALPHA_ROW_1 : mode === 'symbols1' ? SYM1_ROW_1 : SYM2_ROW_1).map((ch, idx) =>
                  renderCharKey(ch, idx)
                )}
              </div>

              {/* Row 2 */}
              <div className={`flex items-center gap-[5px] ${mode === 'letters' ? 'px-[5%]' : ''}`}>
                {(mode === 'letters' ? ALPHA_ROW_2 : mode === 'symbols1' ? SYM1_ROW_2 : SYM2_ROW_2).map((ch, idx) =>
                  renderCharKey(ch, idx)
                )}
              </div>

              {/* Row 3 */}
              <div className="flex items-center gap-[5px]">
                {mode === 'letters' ? (
                  <button
                    type="button"
                    onPointerDown={handleShiftTap}
                    className={`w-[13.5%] min-w-[42px] h-[44px] rounded-[7px] shadow-[0_1px_0_rgba(0,0,0,0.16)] flex items-center justify-center select-none touch-none transition-colors cursor-pointer ${
                      shift !== 'off'
                        ? 'bg-[#c2e7ff] text-[#001d35] dark:bg-[#a8c7fa] dark:text-[#062e6f]'
                        : 'bg-[#d3dbe6] dark:bg-[#44474e] text-[#1f1f1f] dark:text-[#e3e3e3]'
                    }`}
                    aria-label="Shift"
                    title="Shift (double-tap for Caps Lock)"
                  >
                    <ArrowBigUp
                      size={20}
                      className={shift === 'caps' ? 'fill-current underline' : shift === 'once' ? 'fill-current' : ''}
                    />
                  </button>
                ) : (
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      triggerHaptic('light');
                      setMode((prev) => (prev === 'symbols1' ? 'symbols2' : 'symbols1'));
                    }}
                    className={`w-[14%] min-w-[46px] ${specialKeyClass}`}
                  >
                    {mode === 'symbols1' ? '=\\<' : '?123'}
                  </button>
                )}

                {(mode === 'letters' ? ALPHA_ROW_3 : mode === 'symbols1' ? SYM1_ROW_3 : SYM2_ROW_3).map((ch, idx) =>
                  renderCharKey(ch, idx)
                )}

                <button
                  type="button"
                  onPointerDown={handleBackspaceDown}
                  onPointerUp={clearBackspaceRepeat}
                  onPointerLeave={clearBackspaceRepeat}
                  onPointerCancel={clearBackspaceRepeat}
                  className={`w-[13.5%] min-w-[42px] ${specialKeyClass}`}
                  aria-label="Backspace"
                >
                  <Delete size={19} />
                </button>
              </div>

              {/* Row 4: Bottom Gboard Control Row */}
              <div className="flex items-center gap-[5px]">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    triggerHaptic('light');
                    setMode((prev) => (prev === 'letters' ? 'symbols1' : 'letters'));
                  }}
                  className={`w-[14.5%] min-w-[48px] rounded-full ${specialKeyClass}`}
                >
                  {mode === 'letters' ? '?123' : 'ABC'}
                </button>

                <button
                  type="button"
                  onPointerDown={(e) => {
                    handleKeyDownVisual(',', e);
                    insertText(',');
                  }}
                  onPointerUp={clearKeyVisual}
                  onPointerLeave={clearKeyVisual}
                  onPointerCancel={clearKeyVisual}
                  className="w-[10%] min-w-[34px] h-[44px] rounded-[7px] bg-[#d3dbe6] dark:bg-[#44474e] text-[#1f1f1f] dark:text-[#e3e3e3] text-lg flex items-center justify-center cursor-pointer"
                >
                  ,
                </button>

                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    triggerHaptic('light');
                    setMode('emoji');
                  }}
                  className="w-[10%] min-w-[34px] h-[44px] rounded-[7px] bg-[#d3dbe6] dark:bg-[#44474e] text-[#1f1f1f] dark:text-[#e3e3e3] flex items-center justify-center cursor-pointer"
                  aria-label="Emoji"
                >
                  <Smile size={18} />
                </button>

                {/* Spacebar with swipe-to-move-cursor just like Gboard */}
                <button
                  type="button"
                  onPointerDown={handleSpaceDown}
                  onPointerMove={handleSpaceMove}
                  onPointerUp={handleSpaceUp}
                  onPointerLeave={handleSpaceUp}
                  onPointerCancel={handleSpaceUp}
                  className="flex-1 h-[44px] rounded-[7px] bg-white dark:bg-[#323438] text-[#5f6368] dark:text-[#9aa0a6] shadow-[0_1px_0_rgba(0,0,0,0.16)] dark:shadow-[0_1px_0_rgba(0,0,0,0.45)] active:bg-[#dce3ec] dark:active:bg-[#494c52] text-[12px] font-medium flex items-center justify-center select-none touch-none cursor-pointer"
                  aria-label="Space"
                >
                  English
                </button>

                <button
                  type="button"
                  onPointerDown={(e) => {
                    handleKeyDownVisual('.', e);
                    insertText('.');
                  }}
                  onPointerUp={clearKeyVisual}
                  onPointerLeave={clearKeyVisual}
                  onPointerCancel={clearKeyVisual}
                  className="w-[10%] min-w-[34px] h-[44px] rounded-[7px] bg-[#d3dbe6] dark:bg-[#44474e] text-[#1f1f1f] dark:text-[#e3e3e3] text-lg flex items-center justify-center cursor-pointer"
                >
                  .
                </button>

                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    triggerHaptic('medium');
                    pressEnter();
                  }}
                  className="w-[14.5%] min-w-[48px] h-[44px] rounded-full bg-[#c2e7ff] dark:bg-[#a8c7fa] text-[#001d35] dark:text-[#062e6f] shadow-[0_1px_2px_rgba(0,0,0,0.2)] active:scale-95 flex items-center justify-center transition-transform cursor-pointer"
                  aria-label={actionType === 'send' ? 'Send' : actionType === 'search' ? 'Search' : 'Enter'}
                >
                  <ActionIcon size={19} />
                </button>
              </div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

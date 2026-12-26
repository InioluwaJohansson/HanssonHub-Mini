import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  Check,
  Plus,
  Palette,
  RotateCcw,
  Trash2,
  CheckCheck,
  Sparkles,
  SunMedium,
  ImagePlus,
} from 'lucide-react';
import {
  BUBBLE_COLOR_SWATCHES,
  CHAT_THEME_PRESETS,
  ChatThemeConfig,
  DEFAULT_CHAT_THEME,
  DOODLE_BG_DATA_URL,
  PRESAVED_WALLPAPERS,
  WALLPAPER_SWATCHES,
  clearChatThemeOverride,
  compressImageFileToDataUrl,
  getChatThemeOverride,
  getContrastTextColor,
  getGlobalChatTheme,
  getPresavedWallpaperById,
  getWallpaperGalleryIds,
  getWallpaperImage,
  isColorLight,
  removeWallpaperImageFromGallery,
  saveWallpaperImage,
  setChatThemeOverride,
  setGlobalChatTheme,
} from '../utils/chatPreferences';
import { triggerHaptic } from '../utils/haptics';

export interface SimpleChatOption {
  id: string;
  name: string;
  isGroup?: boolean;
}

interface ChatThemeEditorProps {
  mode: 'global' | 'chat';
  chatId?: string;
  chatName?: string;
  chats?: SimpleChatOption[];
  onBack: () => void;
  onApplied?: (message: string) => void;
}

export function ChatThemeEditor({
  mode,
  chatId,
  chatName,
  onBack,
  onApplied,
}: ChatThemeEditorProps) {
  const isGlobal = mode === 'global';
  const [hasOverride, setHasOverride] = useState(() =>
    !isGlobal && chatId ? !!getChatThemeOverride(chatId) : false
  );
  const [draft, setDraft] = useState<ChatThemeConfig>(() => {
    if (!isGlobal && chatId) {
      return getChatThemeOverride(chatId) || getGlobalChatTheme();
    }
    return getGlobalChatTheme();
  });

  const [gallery, setGallery] = useState<{ id: string; dataUrl: string }[]>([]);
  const [activeImageUrl, setActiveImageUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [activeTab, setActiveTab] = useState<'themes' | 'bubbles' | 'wallpaper'>('themes');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const didMountRef = useRef(false);
  const skipAutoSaveRef = useRef(false);

  const isAppDark =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

  // Load saved custom wallpaper gallery from IndexedDB
  useEffect(() => {
    let active = true;
    const loadGallery = async () => {
      const ids = getWallpaperGalleryIds();
      const loaded: { id: string; dataUrl: string }[] = [];
      for (const id of ids) {
        const url = await getWallpaperImage(id);
        if (url) loaded.push({ id, dataUrl: url });
      }
      if (active) setGallery(loaded);
    };
    loadGallery();
    return () => {
      active = false;
    };
  }, []);

  // Load preview image URL when draft uses an IndexedDB uploaded image
  useEffect(() => {
    let active = true;
    if (
      draft.wallpaperType === 'image' &&
      draft.wallpaperImageId &&
      !draft.wallpaperImageId.startsWith('preset_wp_')
    ) {
      const found = gallery.find((g) => g.id === draft.wallpaperImageId);
      if (found) {
        setActiveImageUrl(found.dataUrl);
      } else {
        getWallpaperImage(draft.wallpaperImageId).then((url) => {
          if (active) setActiveImageUrl(url);
        });
      }
    } else {
      setActiveImageUrl(null);
    }
    return () => {
      active = false;
    };
  }, [draft.wallpaperType, draft.wallpaperImageId, gallery]);

  const handleSelectPreset = (presetId: string) => {
    const preset = CHAT_THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    triggerHaptic('light');
    setDraft((prev) => ({
      ...prev,
      presetId: preset.id,
      sentBubbleColor: preset.sentBubbleColor,
      receivedBubbleColor: preset.receivedBubbleColor,
      wallpaperType: preset.wallpaperType,
      wallpaperColor: isAppDark ? preset.wallpaperDarkColor : preset.wallpaperColor,
      wallpaperImageId: null,
      showDoodle: preset.showDoodle,
    }));
  };

  const handleSelectPresavedWallpaper = (wpId: string) => {
    const wp = getPresavedWallpaperById(wpId);
    if (!wp) return;
    triggerHaptic('light');
    setDraft((prev) => ({
      ...prev,
      presetId: 'custom',
      wallpaperType: 'image',
      wallpaperImageId: wp.id,
      wallpaperColor: '',
      showDoodle: wp.showDoodle,
    }));
  };

  const handleUploadWallpaper = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setIsUploading(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 1280, 0.82);
      const id = await saveWallpaperImage(dataUrl);
      setGallery((prev) => [{ id, dataUrl }, ...prev]);
      setActiveImageUrl(dataUrl);
      setDraft((prev) => ({
        ...prev,
        presetId: 'custom',
        wallpaperType: 'image',
        wallpaperImageId: id,
        showDoodle: false,
      }));
      triggerHaptic('success');
    } catch (err) {
      console.error('Failed to process wallpaper image', err);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteGalleryItem = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await removeWallpaperImageFromGallery(id);
    setGallery((prev) => prev.filter((item) => item.id !== id));
    if (draft.wallpaperImageId === id) {
      setDraft((prev) => ({
        ...prev,
        wallpaperType: 'doodle',
        wallpaperImageId: null,
        wallpaperColor: '',
        showDoodle: true,
      }));
    }
  };

  // Auto-save whenever draft changes (global updates all default chats; chat mode updates only this chat)
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (skipAutoSaveRef.current) {
      skipAutoSaveRef.current = false;
      return;
    }
    if (isGlobal) {
      setGlobalChatTheme(draft);
    } else if (chatId) {
      setChatThemeOverride(chatId, draft);
      setHasOverride(true);
    }
  }, [draft, isGlobal, chatId]);

  const handleResetToDefault = () => {
    if (!chatId) return;
    triggerHaptic('light');
    skipAutoSaveRef.current = true;
    clearChatThemeOverride(chatId);
    setHasOverride(false);
    setDraft(getGlobalChatTheme());
    onApplied?.('Reset to default appearance');
    onBack();
  };

  // Live preview computed background style (supports pre-saved wallpapers, uploaded images, gradients, solid colors)
  const presavedWp =
    draft.wallpaperType === 'image' ? getPresavedWallpaperById(draft.wallpaperImageId) : null;

  const previewBgStyle: React.CSSProperties = presavedWp
    ? {
        background: presavedWp.background,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }
    : draft.wallpaperType === 'image' && activeImageUrl
    ? {
        backgroundImage: `url("${activeImageUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }
    : draft.wallpaperType === 'gradient' && draft.wallpaperColor
    ? { background: draft.wallpaperColor }
    : draft.wallpaperColor
    ? { backgroundColor: draft.wallpaperColor }
    : { backgroundColor: isAppDark ? '#0B141A' : '#EFEAE2' };

  const sentText = getContrastTextColor(draft.sentBubbleColor);
  const receivedBg = draft.receivedBubbleColor || (isAppDark ? '#202C33' : '#FFFFFF');
  const receivedText = getContrastTextColor(receivedBg);

  return (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-zinc-950 overflow-hidden">
      {/* Header */}
      <div
        className={`${
          isGlobal ? 'px-5 pt-2.5 pb-3 bg-slate-50 dark:bg-zinc-950' : 'px-4 pt-2.5 pb-2.5 bg-white dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800'
        } flex items-center justify-between gap-2 shrink-0 z-10`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {!isGlobal && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onBack();
              }}
              className="p-2 -ml-2 rounded-full hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 transition-colors cursor-pointer shrink-0"
              aria-label="Back"
            >
              <ChevronLeft size={22} />
            </button>
          )}
          <div className="min-w-0">
            <h3
              className={
                isGlobal
                  ? 'text-2xl font-black text-slate-800 dark:text-zinc-100 flex items-center gap-2 truncate'
                  : 'text-base font-black text-slate-900 dark:text-zinc-100 leading-tight truncate flex items-center gap-1.5'
              }
            >
              <Palette size={isGlobal ? 24 : 17} className="text-[#00A884] shrink-0" />
              {isGlobal ? 'Appearance' : 'Chat Theme'}
            </h3>
            <p
              className={
                isGlobal
                  ? 'text-xs text-slate-500 dark:text-zinc-400 font-medium tracking-wide truncate'
                  : 'text-[11px] text-slate-500 dark:text-zinc-400 truncate'
              }
            >
              {isGlobal
                ? 'Applies to chats without their own custom theme'
                : `Applies only to ${chatName || 'this chat'}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {!isGlobal && hasOverride && (
            <button
              type="button"
              onClick={handleResetToDefault}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-1 cursor-pointer shrink-0"
            >
              <RotateCcw size={13} />
              Reset
            </button>
          )}
          {isGlobal && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onBack();
              }}
              className="p-2.5 rounded-full hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 transition-colors cursor-pointer shrink-0"
              aria-label="Back to Settings"
              title="Go Back"
            >
              <ChevronLeft size={24} />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-3">
        {/* Live WhatsApp-style Preview */}
        <div
          style={previewBgStyle}
          className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-zinc-800 shadow-sm p-3.5 min-h-[160px] flex flex-col justify-center gap-2 shrink-0"
        >
          {draft.showDoodle && (
            <div
              className="absolute inset-0 pointer-events-none opacity-35 dark:opacity-15 dark:invert"
              style={{
                backgroundImage: DOODLE_BG_DATA_URL,
                backgroundSize: '100px 100px',
              }}
            />
          )}
          {draft.wallpaperDim > 0 && (
            <div
              className="absolute inset-0 pointer-events-none bg-black"
              style={{ opacity: draft.wallpaperDim }}
            />
          )}

          <div className="relative z-10 flex justify-center mb-0.5">
            <span className="px-2.5 py-0.5 rounded-lg bg-white/95 dark:bg-[#182229]/95 text-[11px] font-medium text-[#54656F] dark:text-[#8696A0] shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]">
              Today
            </span>
          </div>

          <div className="relative z-10 flex justify-start">
            <div
              style={{ backgroundColor: receivedBg, color: receivedText }}
              className="px-3 py-2 rounded-2xl rounded-tl-sm max-w-[78%] shadow-sm border border-black/5"
            >
              <p style={{ color: receivedText }} className="text-[13px] font-normal leading-snug">
                Hey! How does this theme look?
              </p>
              <p style={{ color: receivedText }} className="text-[10px] text-right mt-0.5 opacity-60 tabular-nums">10:42 AM</p>
            </div>
          </div>

          <div className="relative z-10 flex justify-end">
            <div
              style={{ backgroundColor: draft.sentBubbleColor, color: sentText }}
              className="px-3 py-2 rounded-2xl rounded-tr-sm max-w-[78%] shadow-sm border border-black/5"
            >
              <p style={{ color: sentText }} className="text-[13px] font-normal leading-snug">
                Love it — looks crisp and clean!
              </p>
              <div style={{ color: sentText }} className="flex items-center justify-end gap-1 mt-0.5 opacity-75">
                <span className="text-[10px] tabular-nums">10:43 AM</span>
                <CheckCheck size={12} />
              </div>
            </div>
          </div>
        </div>

        {/* Always-accessible Wallpaper Dimming & Doodle Pattern Controls */}
        <div className="bg-white dark:bg-zinc-900 rounded-2xl px-3.5 py-3 border border-slate-200 dark:border-zinc-800 flex flex-col gap-3 shrink-0">
          {/* Dimming slider (always visible just like WhatsApp) */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-zinc-100 flex items-center gap-1.5">
                <SunMedium size={15} className="text-[#00A884]" />
                Wallpaper Dimming
              </span>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 tabular-nums">
                {Math.round(draft.wallpaperDim * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.75}
              step={0.05}
              value={draft.wallpaperDim}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  wallpaperDim: parseFloat(e.target.value),
                }))
              }
              className="w-full accent-[#00A884] cursor-pointer"
            />
          </div>

          <div className="h-px bg-slate-100 dark:bg-zinc-800 w-full" />

          {/* Doodle Pattern Toggle Switch */}
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-slate-800 dark:text-zinc-100">Doodle Pattern</p>
              <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                Overlay subtle chat doodle artwork
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.showDoodle}
              onClick={() => {
                triggerHaptic('light');
                setDraft((prev) => ({
                  ...prev,
                  presetId: 'custom',
                  showDoodle: !prev.showDoodle,
                }));
              }}
              className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer ${
                draft.showDoodle ? 'bg-[#00A884]' : 'bg-slate-300 dark:bg-zinc-700'
              }`}
            >
              <div
                className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all shadow-sm ${
                  draft.showDoodle ? 'left-7' : 'left-1'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Sub Tabs */}
        <div className="grid grid-cols-3 gap-1.5 bg-slate-200/70 dark:bg-zinc-800/80 p-1 rounded-xl shrink-0">
          {[
            { id: 'themes', label: 'Themes', icon: Sparkles },
            { id: 'bubbles', label: 'Bubbles', icon: Palette },
            { id: 'wallpaper', label: 'Wallpaper', icon: ImagePlus },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setActiveTab(tab.id as any);
                }}
                className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 shadow-sm'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                }`}
              >
                <Icon size={14} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        {activeTab === 'themes' && (
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-3.5 border border-slate-200 dark:border-zinc-800 flex flex-col gap-2.5">
            <p className="text-xs font-bold text-slate-700 dark:text-zinc-200">
              Chat Themes
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {CHAT_THEME_PRESETS.map((preset) => {
                const selected = draft.presetId === preset.id;
                const bg = isAppDark ? preset.wallpaperDarkColor : preset.wallpaperColor;
                const bgStyle: React.CSSProperties =
                  preset.wallpaperType === 'gradient'
                    ? { background: bg }
                    : { backgroundColor: bg };
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`rounded-xl overflow-hidden border-2 transition-all text-left cursor-pointer active:scale-[0.98] ${
                      selected
                        ? 'border-[#00A884] ring-2 ring-[#00A884]/25'
                        : 'border-slate-200 dark:border-zinc-700 hover:border-slate-300 dark:hover:border-zinc-600'
                    }`}
                  >
                    <div
                      style={bgStyle}
                      className="h-16 p-2 flex flex-col justify-between relative"
                    >
                      {preset.showDoodle && (
                        <div
                          className="absolute inset-0 opacity-30 pointer-events-none"
                          style={{
                            backgroundImage: DOODLE_BG_DATA_URL,
                            backgroundSize: '80px 80px',
                          }}
                        />
                      )}
                      <div
                        style={{ backgroundColor: preset.receivedBubbleColor }}
                        className="relative z-10 w-10 h-3.5 rounded-full rounded-tl-sm shadow-sm border border-black/10"
                      />
                      <div className="relative z-10 flex justify-end">
                        <div
                          style={{ backgroundColor: preset.sentBubbleColor }}
                          className="w-12 h-3.5 rounded-full rounded-tr-sm shadow-sm border border-black/10"
                        />
                      </div>
                      {selected && (
                        <div className="absolute top-1.5 right-1.5 z-20 w-5 h-5 rounded-full bg-[#00A884] text-white flex items-center justify-center shadow">
                          <Check size={12} strokeWidth={3} />
                        </div>
                      )}
                    </div>
                    <div className="px-2 py-1.5 bg-white dark:bg-zinc-900 flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-800 dark:text-zinc-200 truncate">
                        {preset.name}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'bubbles' && (
          <div className="flex flex-col gap-3">
            {/* Sent Message Bubble Color */}
            <div className="bg-white dark:bg-zinc-900 rounded-2xl p-3.5 border border-slate-200 dark:border-zinc-800 flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                    Sent Message Bubble
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                    Messages you send
                  </p>
                </div>
                <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 cursor-pointer">
                  <input
                    type="color"
                    value={draft.sentBubbleColor}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        presetId: 'custom',
                        sentBubbleColor: e.target.value,
                      }))
                    }
                    className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="text-[11px] font-mono font-bold text-slate-700 dark:text-zinc-200 uppercase">
                    {draft.sentBubbleColor}
                  </span>
                </label>
              </div>
              <div className="grid grid-cols-6 sm:grid-cols-10 gap-2">
                {BUBBLE_COLOR_SWATCHES.map((hex) => {
                  const active = draft.sentBubbleColor.toLowerCase() === hex.toLowerCase();
                  return (
                    <button
                      key={`sent-${hex}`}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setDraft((prev) => ({
                          ...prev,
                          presetId: 'custom',
                          sentBubbleColor: hex,
                        }));
                      }}
                      style={{ backgroundColor: hex }}
                      className={`w-8 h-8 rounded-full flex items-center justify-center border transition-transform active:scale-95 cursor-pointer ${
                        active
                          ? 'ring-2 ring-[#00A884] border-slate-900 dark:border-white scale-110'
                          : 'border-black/15 dark:border-white/20'
                      }`}
                    >
                      {active && (
                        <Check
                          size={13}
                          strokeWidth={3}
                          className={isColorLight(hex) ? 'text-zinc-900' : 'text-white'}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Received Message Bubble Color */}
            <div className="bg-white dark:bg-zinc-900 rounded-2xl p-3.5 border border-slate-200 dark:border-zinc-800 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                    Received Message Bubble
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                    Messages from others
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setDraft((prev) => ({
                        ...prev,
                        presetId: 'custom',
                        receivedBubbleColor: null,
                      }));
                    }}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                      draft.receivedBubbleColor === null
                        ? 'bg-[#00A884]/15 border-[#00A884] text-[#00A884]'
                        : 'bg-slate-100 dark:bg-zinc-800 border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300'
                    }`}
                  >
                    Auto
                  </button>
                  <label className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 cursor-pointer">
                    <input
                      type="color"
                      value={draft.receivedBubbleColor || (isAppDark ? '#202C33' : '#FFFFFF')}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          presetId: 'custom',
                          receivedBubbleColor: e.target.value,
                        }))
                      }
                      className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                    />
                    <span className="text-[10px] font-mono font-bold text-slate-700 dark:text-zinc-200 uppercase">
                      {draft.receivedBubbleColor || 'AUTO'}
                    </span>
                  </label>
                </div>
              </div>
              <div className="grid grid-cols-6 sm:grid-cols-10 gap-2">
                {BUBBLE_COLOR_SWATCHES.map((hex) => {
                  const active =
                    draft.receivedBubbleColor?.toLowerCase() === hex.toLowerCase();
                  return (
                    <button
                      key={`recv-${hex}`}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setDraft((prev) => ({
                          ...prev,
                          presetId: 'custom',
                          receivedBubbleColor: hex,
                        }));
                      }}
                      style={{ backgroundColor: hex }}
                      className={`w-8 h-8 rounded-full flex items-center justify-center border transition-transform active:scale-95 cursor-pointer ${
                        active
                          ? 'ring-2 ring-[#00A884] border-slate-900 dark:border-white scale-110'
                          : 'border-black/15 dark:border-white/20'
                      }`}
                    >
                      {active && (
                        <Check
                          size={13}
                          strokeWidth={3}
                          className={isColorLight(hex) ? 'text-zinc-900' : 'text-white'}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'wallpaper' && (
          <div className="flex flex-col gap-3">
            {/* Upload Custom Image & Saved Library (max 3 per row, circular + next to last photo) */}
            <div className="bg-white dark:bg-zinc-900 rounded-2xl p-3.5 border border-slate-200 dark:border-zinc-800 flex flex-col gap-2.5">
              <p className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                My Saved Wallpapers
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleUploadWallpaper}
              />

              <div className="grid grid-cols-3 gap-2.5 pt-0.5">
                {gallery.map((item) => {
                  const active =
                    draft.wallpaperType === 'image' &&
                    draft.wallpaperImageId === item.id;
                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        triggerHaptic('light');
                        setDraft((prev) => ({
                          ...prev,
                          presetId: 'custom',
                          wallpaperType: 'image',
                          wallpaperImageId: item.id,
                          showDoodle: false,
                        }));
                      }}
                      className={`relative aspect-[3/4] rounded-xl overflow-hidden border-2 cursor-pointer ${
                        active ? 'border-[#00A884] ring-2 ring-[#00A884]/25' : 'border-transparent'
                      }`}
                    >
                      <img
                        src={item.dataUrl}
                        alt="Saved wallpaper"
                        className="w-full h-full object-cover"
                      />
                      {active && (
                        <div className="absolute top-1.5 left-1.5 w-5 h-5 rounded-full bg-[#00A884] text-white flex items-center justify-center shadow">
                          <Check size={11} strokeWidth={3} />
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={(e) => handleDeleteGalleryItem(item.id, e)}
                        className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                        title="Remove photo"
                      >
                        <Trash2 size={10} />
                      </button>
                    </div>
                  );
                })}

                {/* Circular plus sign directly next to the last picture */}
                <div className="aspect-[3/4] flex flex-col items-center justify-center gap-1.5">
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => {
                      triggerHaptic('light');
                      fileInputRef.current?.click();
                    }}
                    title="Add photo from device"
                    aria-label="Add photo from device"
                    className="w-14 h-14 rounded-full border-2 border-dashed border-[#00A884]/60 bg-[#00A884]/10 hover:bg-[#00A884]/20 text-[#00A884] flex items-center justify-center transition-all active:scale-95 cursor-pointer disabled:opacity-60 shadow-sm"
                  >
                    <Plus size={24} strokeWidth={2.5} />
                  </button>
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
                    {isUploading ? 'Saving...' : 'Add photo'}
                  </span>
                </div>
              </div>
            </div>

            {/* Pre-saved WhatsApp-style Wallpapers (max 3 per row) */}
            <div className="bg-white dark:bg-zinc-900 rounded-2xl p-3.5 border border-slate-200 dark:border-zinc-800 flex flex-col gap-2.5">
              <p className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                Pre-saved Wallpapers
              </p>
              <div className="grid grid-cols-3 gap-2.5">
                {PRESAVED_WALLPAPERS.map((wp) => {
                  const active =
                    draft.wallpaperType === 'image' && draft.wallpaperImageId === wp.id;
                  return (
                    <button
                      key={wp.id}
                      type="button"
                      onClick={() => handleSelectPresavedWallpaper(wp.id)}
                      className={`relative aspect-[3/4] rounded-xl overflow-hidden border-2 flex items-end p-1.5 cursor-pointer transition-transform active:scale-95 ${
                        active
                          ? 'border-[#00A884] ring-2 ring-[#00A884]/25'
                          : 'border-slate-200 dark:border-zinc-700'
                      }`}
                      style={{
                        background: wp.background,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                      }}
                    >
                      {wp.showDoodle && (
                        <div
                          className="absolute inset-0 opacity-30 pointer-events-none"
                          style={{
                            backgroundImage: DOODLE_BG_DATA_URL,
                            backgroundSize: '70px 70px',
                          }}
                        />
                      )}
                      {active && (
                        <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#00A884] text-white flex items-center justify-center shadow">
                          <Check size={11} strokeWidth={3} />
                        </div>
                      )}
                      <span className="relative z-10 text-[9px] font-bold px-1.5 py-0.5 rounded bg-black/45 text-white leading-none truncate max-w-full">
                        {wp.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Built-in Colors & Gradients */}
            <div className="bg-white dark:bg-zinc-900 rounded-2xl p-3.5 border border-slate-200 dark:border-zinc-800 flex flex-col gap-2.5">
              <p className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                Solid Colors &amp; Gradients
              </p>
              <div className="grid grid-cols-4 gap-2">
                {WALLPAPER_SWATCHES.map((sw) => {
                  const active =
                    draft.wallpaperType === sw.type &&
                    draft.wallpaperColor === sw.value &&
                    !draft.wallpaperImageId;
                  const swatchStyle: React.CSSProperties =
                    sw.type === 'gradient'
                      ? { background: sw.value }
                      : { backgroundColor: sw.value };
                  return (
                    <button
                      key={sw.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setDraft((prev) => ({
                          ...prev,
                          presetId: 'custom',
                          wallpaperType: sw.type,
                          wallpaperColor: sw.value,
                          wallpaperImageId: null,
                          showDoodle: sw.showDoodle,
                        }));
                      }}
                      className={`h-14 rounded-xl relative overflow-hidden border-2 flex items-end p-1.5 cursor-pointer transition-transform active:scale-95 ${
                        active
                          ? 'border-[#00A884] ring-2 ring-[#00A884]/25'
                          : 'border-slate-200 dark:border-zinc-700'
                      }`}
                      style={swatchStyle}
                    >
                      {sw.showDoodle && (
                        <div
                          className="absolute inset-0 opacity-25 pointer-events-none"
                          style={{
                            backgroundImage: DOODLE_BG_DATA_URL,
                            backgroundSize: '70px 70px',
                          }}
                        />
                      )}
                      {active && (
                        <div className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#00A884] text-white flex items-center justify-center">
                          <Check size={10} strokeWidth={3} />
                        </div>
                      )}
                      <span className="relative z-10 text-[9px] font-bold px-1.5 py-0.5 rounded bg-black/35 text-white leading-none">
                        {sw.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

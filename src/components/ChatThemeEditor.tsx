import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Plus,
  Trash2,
  CheckCheck,
  Sun,
  Contrast,
} from 'lucide-react';
import {
  CHAT_THEME_PRESETS,
  ChatThemeConfig,
  DOODLE_BG_DATA_URL,
  MESSAGE_FONT_SIZE_MAX,
  MESSAGE_FONT_SIZE_MIN,
  MESSAGE_FONT_WEIGHT_OPTIONS,
  PRESAVED_WALLPAPERS,
  WALLPAPER_SWATCHES,
  compressImageFileToDataUrl,
  getChatThemeOverride,
  getContrastTextColor,
  getGlobalChatTheme,
  getPresavedWallpaperById,
  getWallpaperGalleryIds,
  getWallpaperImage,
  removeWallpaperImageFromGallery,
  saveWallpaperImage,
  setChatThemeOverride,
  setGlobalChatTheme,
} from '../utils/chatPreferences';
import { triggerHaptic } from '../utils/haptics';
import { CircularColorPicker } from './CircularColorPicker';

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

interface SwipeSlideItem {
  key: string;
  kind: 'preset' | 'user_photo' | 'presaved' | 'swatch';
  label: string;
  apply: (prev: ChatThemeConfig, isDark: boolean) => ChatThemeConfig;
  matches: (draft: ChatThemeConfig) => boolean;
}

export function ChatThemeEditor({
  mode,
  chatId,
  chatName,
  onBack,
  onApplied,
}: ChatThemeEditorProps) {
  const isGlobal = mode === 'global';
  const [draft, setDraft] = useState<ChatThemeConfig>(() => {
    if (!isGlobal && chatId) {
      return getChatThemeOverride(chatId) || getGlobalChatTheme();
    }
    return getGlobalChatTheme();
  });

  const [gallery, setGallery] = useState<{ id: string; dataUrl: string }[]>([]);
  const [activeImageUrl, setActiveImageUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  // WhatsApp Preview UI controls
  const [showDimSlider, setShowDimSlider] = useState(false);
  const [showCustomizeSheet, setShowCustomizeSheet] = useState(false);
  const [customizeTab, setCustomizeTab] = useState<'bubbles' | 'wallpaper'>('bubbles');
  const [activeSlideKey, setActiveSlideKey] = useState<string | null>(null);

  // Reactive light/dark mode sync
  const [isAppDark, setIsAppDark] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    const sync = () => setIsAppDark(document.documentElement.classList.contains('dark'));
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  // Swipe carousel state
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const dimTrackRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Draggable bottom sheet dismiss state
  const [sheetDragY, setSheetDragY] = useState(0);
  const [isSheetDragging, setIsSheetDragging] = useState(false);
  const sheetDragStartYRef = useRef<number | null>(null);

  const handleSheetDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    sheetDragStartYRef.current = e.clientY;
    setIsSheetDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handleSheetDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (sheetDragStartYRef.current === null) return;
    const dy = Math.max(0, e.clientY - sheetDragStartYRef.current);
    setSheetDragY(dy);
  };

  const handleSheetDragEnd = () => {
    if (sheetDragStartYRef.current === null) return;
    const finalY = sheetDragY;
    sheetDragStartYRef.current = null;
    setIsSheetDragging(false);
    if (finalY >= 85) {
      setSheetDragY(0);
      setShowCustomizeSheet(false);
    } else {
      setSheetDragY(0);
    }
  };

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

  // Unified swipeable deck: app themes -> user uploaded wallpapers -> pre-saved wallpapers -> solid/gradients
  const swipeSlides = useMemo<SwipeSlideItem[]>(() => {
    const items: SwipeSlideItem[] = [];

    for (const preset of CHAT_THEME_PRESETS) {
      items.push({
        key: `preset:${preset.id}`,
        kind: 'preset',
        label: preset.name,
        apply: (prev, dark) => ({
          ...prev,
          presetId: preset.id,
          sentBubbleColor: preset.sentBubbleColor,
          receivedBubbleColor: preset.receivedBubbleColor,
          wallpaperType: preset.wallpaperType,
          wallpaperColor: dark ? preset.wallpaperDarkColor : preset.wallpaperColor,
          wallpaperImageId: null,
          showDoodle: preset.showDoodle,
        }),
        matches: (d) =>
          d.presetId === preset.id && !d.wallpaperImageId,
      });
    }

    for (const img of gallery) {
      items.push({
        key: `user:${img.id}`,
        kind: 'user_photo',
        label: 'My Photo',
        apply: (prev) => ({
          ...prev,
          presetId: 'custom',
          wallpaperType: 'image',
          wallpaperImageId: img.id,
          wallpaperColor: '',
          showDoodle: false,
        }),
        matches: (d) => d.wallpaperType === 'image' && d.wallpaperImageId === img.id,
      });
    }

    for (const wp of PRESAVED_WALLPAPERS) {
      items.push({
        key: `presaved:${wp.id}`,
        kind: 'presaved',
        label: wp.name,
        apply: (prev) => ({
          ...prev,
          presetId: 'custom',
          wallpaperType: 'image',
          wallpaperImageId: wp.id,
          wallpaperColor: '',
          showDoodle: wp.showDoodle,
        }),
        matches: (d) => d.wallpaperType === 'image' && d.wallpaperImageId === wp.id,
      });
    }

    for (const sw of WALLPAPER_SWATCHES) {
      items.push({
        key: `swatch:${sw.id}`,
        kind: 'swatch',
        label: sw.name,
        apply: (prev) => ({
          ...prev,
          presetId: 'custom',
          wallpaperType: sw.type,
          wallpaperColor: sw.value,
          wallpaperImageId: null,
          showDoodle: sw.showDoodle,
        }),
        matches: (d) =>
          !d.wallpaperImageId &&
          d.wallpaperType === sw.type &&
          d.wallpaperColor === sw.value,
      });
    }

    return items;
  }, [gallery]);

  const activeSlideIndex = useMemo(() => {
    if (activeSlideKey) {
      const explicitIdx = swipeSlides.findIndex((s) => s.key === activeSlideKey);
      if (explicitIdx >= 0) return explicitIdx;
    }
    const matchedIdx = swipeSlides.findIndex((s) => s.matches(draft));
    return matchedIdx >= 0 ? matchedIdx : 0;
  }, [activeSlideKey, swipeSlides, draft]);

  const applySlideByIndex = (idx: number) => {
    if (swipeSlides.length === 0) return;
    const clamped = ((idx % swipeSlides.length) + swipeSlides.length) % swipeSlides.length;
    const item = swipeSlides[clamped];
    if (!item) return;
    triggerHaptic('light');
    setActiveSlideKey(item.key);
    setDraft((prev) => item.apply(prev, isAppDark));
  };

  const handleConfirmTheme = () => {
    triggerHaptic('success');
    if (isGlobal) {
      setGlobalChatTheme(draft);
      onApplied?.('Default chat theme updated');
    } else if (chatId) {
      setChatThemeOverride(chatId, draft);
      onApplied?.(`Theme updated for ${chatName || 'this chat'}`);
    }
    onBack();
  };

  const handleSelectPresavedWallpaper = (wpId: string) => {
    const wp = getPresavedWallpaperById(wpId);
    if (!wp) return;
    triggerHaptic('light');
    setActiveSlideKey(`presaved:${wp.id}`);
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
      setActiveSlideKey(`user:${id}`);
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
      setActiveSlideKey(null);
      setDraft((prev) => ({
        ...prev,
        wallpaperType: 'doodle',
        wallpaperImageId: null,
        wallpaperColor: '',
        showDoodle: true,
      }));
    }
  };

  // Horizontal swipe gestures directly on the full-screen preview canvas
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('button, input, [data-no-swipe="true"]')) return;
    if (showDimSlider) setShowDimSlider(false);
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
    setIsDragging(true);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) > Math.abs(dy)) {
      setDragOffsetX(dx * 0.45);
    }
  };

  const handleCanvasPointerUp = () => {
    const dx = dragOffsetX;
    swipeStartRef.current = null;
    setIsDragging(false);
    setDragOffsetX(0);
    if (dx < -26) {
      applySlideByIndex(activeSlideIndex + 1);
    } else if (dx > 26) {
      applySlideByIndex(activeSlideIndex - 1);
    }
  };

  // Vertical WhatsApp dimming slider pointer interaction (top = 0% dim, bottom = 75% dim)
  const updateDimFromPointerY = (clientY: number) => {
    const el = dimTrackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratioFromTop = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    const nextDim = Math.round(ratioFromTop * 0.75 * 100) / 100;
    setDraft((prev) => ({ ...prev, wallpaperDim: nextDim }));
  };

  const handleDimPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    updateDimFromPointerY(e.clientY);
  };

  const handleDimPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    updateDimFromPointerY(e.clientY);
  };

  // Live preview computed background style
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
  const previewFontSize = draft.messageFontSize ?? 14;
  const previewFontWeight = draft.messageFontWeight ?? 400;

  const dimRatio = Math.max(0, Math.min(1, draft.wallpaperDim / 0.75));

  // Compact sliding dot window (max 7 dots visible) so the pill stays crisp with many items
  const MAX_DOTS = 7;
  const dotWindowStart = useMemo(() => {
    if (swipeSlides.length <= MAX_DOTS) return 0;
    const half = Math.floor(MAX_DOTS / 2);
    return Math.max(0, Math.min(swipeSlides.length - MAX_DOTS, activeSlideIndex - half));
  }, [swipeSlides.length, activeSlideIndex]);
  const visibleDots = swipeSlides.slice(dotWindowStart, dotWindowStart + MAX_DOTS);

  return (
    <div className="absolute inset-0 z-[140] flex flex-col bg-[#EFEAE2] dark:bg-[#0B141A] overflow-hidden select-none">
      {/* Top Preview Header — fully adapts to Light & Dark theme */}
      <div className="h-14 px-3 bg-white/85 dark:bg-[#111B21]/92 backdrop-blur-md border-b border-black/10 dark:border-white/10 flex items-center justify-between shrink-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onBack();
            }}
            className="w-10 h-10 -ml-1 rounded-full flex items-center justify-center text-zinc-900 dark:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            aria-label="Back"
          >
            <ArrowLeft size={22} />
          </button>
          <span className="text-[19px] font-semibold text-zinc-900 dark:text-white tracking-tight truncate leading-tight">
            Preview
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleConfirmTheme}
            className="w-10 h-10 rounded-full bg-[#21C063] hover:bg-[#1da856] active:scale-95 text-white dark:text-[#082412] flex items-center justify-center shadow-lg transition-transform cursor-pointer"
            aria-label="Apply chat theme"
            title="Apply theme"
          >
            <Check size={22} strokeWidth={2.8} />
          </button>
        </div>
      </div>

      {/* Full-bleed Swipeable Wallpaper & Sample Bubbles Canvas */}
      <div
        className="relative flex-1 min-h-0 overflow-hidden touch-pan-y cursor-grab active:cursor-grabbing"
        style={previewBgStyle}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
      >
        {/* Optional Doodle Layer */}
        {draft.showDoodle && (
          <div
            className="absolute inset-0 pointer-events-none opacity-35 dark:opacity-15 dark:invert"
            style={{
              backgroundImage: DOODLE_BG_DATA_URL,
              backgroundSize: '110px 110px',
            }}
          />
        )}

        {/* Wallpaper Dimming Overlay */}
        {draft.wallpaperDim > 0 && (
          <div
            className="absolute inset-0 pointer-events-none bg-black transition-opacity duration-75"
            style={{ opacity: draft.wallpaperDim }}
          />
        )}

        {/* Sample Chat Bubbles */}
        <div
          className="relative z-10 flex flex-col gap-3 px-4 pt-4"
          style={{
            transform: `translate3d(${dragOffsetX}px, 0, 0)`,
            transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          {/* Centered Date Chip — adapts to Light & Dark theme */}
          <div className="flex justify-center">
            <span className="px-3 py-1 rounded-lg bg-white/95 dark:bg-[#182229]/90 text-[#54656F] dark:text-[#E9EDEF] text-[12px] font-medium shadow-sm">
              Today
            </span>
          </div>

          {/* Incoming Sample Bubble */}
          <div className="flex justify-start">
            <div className="relative max-w-[78%]">
              <svg
                viewBox="0 0 8 13"
                width="8"
                height="13"
                className="absolute top-0 -left-[7px] pointer-events-none"
                style={{ fill: receivedBg }}
              >
                <path d="M1.533,2.568L8,11.193V1H2.812C1.042,1,0.474,2.156,1.533,2.568z" />
              </svg>
              <div
                style={{ backgroundColor: receivedBg, color: receivedText }}
                className="px-3 py-2 rounded-[14px] rounded-tl-none shadow-md"
              >
                <p
                  className="leading-[1.35] transition-[font-size,font-weight] duration-100"
                  style={{ fontSize: `${previewFontSize}px`, fontWeight: previewFontWeight }}
                >
                  Swipe left or right to preview more themes 🎨✨
                </p>
                <p className="text-[11px] text-right mt-0.5 opacity-60 tabular-nums">
                  4:24 pm
                </p>
              </div>
            </div>
          </div>

          {/* Outgoing Sample Bubble */}
          <div className="flex justify-end">
            <div className="relative max-w-[82%]">
              <svg
                viewBox="0 0 8 13"
                width="8"
                height="13"
                className="absolute top-0 -right-[7px] pointer-events-none"
                style={{ fill: draft.sentBubbleColor }}
              >
                <path d="M5.188,1H0v11.193l6.467-8.625C7.526,2.156,6.958,1,5.188,1z" />
              </svg>
              <div
                style={{ backgroundColor: draft.sentBubbleColor, color: sentText }}
                className="px-3 py-2 rounded-[14px] rounded-tr-none shadow-md"
              >
                <p
                  className="leading-[1.35] transition-[font-size,font-weight] duration-100"
                  style={{ fontSize: `${previewFontSize}px`, fontWeight: previewFontWeight }}
                >
                  {isGlobal
                    ? 'This will replace your existing default chat theme. Only you see your chat themes.'
                    : `This will apply to ${chatName || 'this chat'}. Only you see your chat themes.`}
                </p>
                <div className="flex items-center justify-end gap-1 mt-0.5">
                  <span className="text-[11px] opacity-75 tabular-nums">4:24 pm</span>
                  <CheckCheck size={14} className="text-[#53BDEB]" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Floating Bottom Controls Bar — adheres to Light & Dark theme */}
        <div
          data-no-swipe="true"
          className="absolute left-0 right-0 bottom-5 z-20 flex items-end justify-between px-4 pointer-events-none"
        >
          {/* Bottom-Left: Circular Sent Bubble Color Swatch */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setShowDimSlider(false);
              setShowCustomizeSheet(true);
            }}
            className="pointer-events-auto w-12 h-12 rounded-full border-[2.5px] border-white dark:border-zinc-200 shadow-xl flex items-center justify-center active:scale-95 transition-transform cursor-pointer ring-2 ring-black/20 dark:ring-black/40"
            style={{ backgroundColor: draft.sentBubbleColor }}
            title="Customize colors & wallpaper"
            aria-label="Customize colors and wallpaper"
          />

          {/* Bottom-Center: Pagination Dots Pill */}
          <div className="pointer-events-auto bg-white/95 dark:bg-[#1F2C34]/95 border border-black/10 dark:border-white/15 backdrop-blur-md rounded-full px-3.5 py-2 shadow-xl flex items-center gap-2 mb-1.5">
            {visibleDots.map((slide, i) => {
              const realIdx = dotWindowStart + i;
              const active = realIdx === activeSlideIndex;
              return (
                <button
                  key={slide.key}
                  type="button"
                  onClick={() => applySlideByIndex(realIdx)}
                  aria-label={`Select ${slide.label}`}
                  title={slide.label}
                  className={`rounded-full transition-all cursor-pointer ${
                    active
                      ? 'w-2 h-2 bg-zinc-900 dark:bg-white'
                      : 'w-1.5 h-1.5 bg-zinc-400/75 dark:bg-white/35 hover:bg-zinc-600 dark:hover:bg-white/60'
                  }`}
                />
              );
            })}
          </div>

          {/* Bottom-Right: Brightness / Dimness Button + Vertical Dim Slider Pill */}
          <div className="pointer-events-auto flex flex-col items-center gap-3 relative">
            {showDimSlider && (
              <div
                className="w-12 h-52 rounded-full bg-white/95 dark:bg-[#1F2C34]/95 border border-black/10 dark:border-white/15 backdrop-blur-md shadow-2xl p-1.5 flex flex-col items-center touch-none cursor-ns-resize"
                onPointerDown={handleDimPointerDown}
                onPointerMove={handleDimPointerMove}
                role="slider"
                aria-label="Wallpaper dimming"
                aria-valuemin={0}
                aria-valuemax={75}
                aria-valuenow={Math.round(draft.wallpaperDim * 100)}
              >
                <div ref={dimTrackRef} className="relative w-full h-full flex items-center justify-center">
                  <div className="w-[3px] h-full rounded-full bg-zinc-300 dark:bg-white/25" />
                  <div
                    className="absolute left-0 right-0 h-20 rounded-full bg-zinc-900 dark:bg-white flex items-start justify-center pt-2.5 shadow-md pointer-events-none"
                    style={{
                      top: `calc(${dimRatio * 100}% - ${dimRatio * 80}px)`,
                    }}
                  >
                    <Contrast size={17} className="text-white dark:text-zinc-900" />
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setShowDimSlider((prev) => !prev);
              }}
              className={`w-12 h-12 rounded-full shadow-xl border border-black/10 dark:border-white/15 flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
                showDimSlider
                  ? 'bg-white dark:bg-[#2A3942] text-zinc-950 dark:text-white ring-2 ring-[#21C063]'
                  : 'bg-white/95 dark:bg-[#1F2C34]/95 text-zinc-900 dark:text-white'
              }`}
              title="Adjust wallpaper dimness"
              aria-label="Adjust wallpaper dimness"
            >
              <Sun size={24} strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </div>

      {/* Hidden File Input for Custom Wallpaper Upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleUploadWallpaper}
      />

      {/* Slide-up Customization Drawer (Circular Color Pickers, Wallpapers, Doodle Toggle) */}
      {showCustomizeSheet && (
        <div
          className="absolute inset-0 z-[150] bg-black/50 backdrop-blur-[2px] flex flex-col justify-end"
          onClick={() => setShowCustomizeSheet(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              transform: sheetDragY > 0 ? `translateY(${sheetDragY}px)` : undefined,
              transition: isSheetDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="bg-white dark:bg-[#111B21] rounded-t-3xl max-h-[76vh] flex flex-col shadow-2xl border-t border-black/10 dark:border-white/10 overflow-hidden"
          >
            {/* Draggable horizontal bar to drag down and close */}
            <div
              onPointerDown={handleSheetDragStart}
              onPointerMove={handleSheetDragMove}
              onPointerUp={handleSheetDragEnd}
              onPointerCancel={handleSheetDragEnd}
              className="w-full pt-2.5 pb-1.5 flex items-center justify-center shrink-0 touch-none cursor-grab active:cursor-grabbing select-none"
              aria-label="Drag down to close"
              role="button"
            >
              <div className="w-11 h-1.5 rounded-full bg-zinc-300 dark:bg-zinc-600" />
            </div>

            <div className="flex items-center justify-start px-4 pt-1 pb-2.5 border-b border-slate-100 dark:border-white/10 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCustomizeTab('bubbles')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                    customizeTab === 'bubbles'
                      ? 'bg-[#00A884] text-white'
                      : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'
                  }`}
                >
                  Bubble Colors
                </button>
                <button
                  type="button"
                  onClick={() => setCustomizeTab('wallpaper')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                    customizeTab === 'wallpaper'
                      ? 'bg-[#00A884] text-white'
                      : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'
                  }`}
                >
                  Wallpaper
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-5 pb-6">
              {customizeTab === 'bubbles' ? (
                <div className="flex flex-col gap-5">
                  <div className="grid grid-cols-2 gap-4 items-start">
                    {/* Sent Message Bubble Circular Color Picker */}
                    <div className="flex flex-col items-center gap-2.5">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-4 h-4 rounded-full border border-black/15 dark:border-white/25 shrink-0"
                          style={{ backgroundColor: draft.sentBubbleColor }}
                        />
                        <span className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                          Sent Bubble
                        </span>
                      </div>
                      <CircularColorPicker
                        size={136}
                        value={draft.sentBubbleColor}
                        onChange={(hex) =>
                          setDraft((prev) => ({
                            ...prev,
                            presetId: 'custom',
                            sentBubbleColor: hex,
                          }))
                        }
                      />
                    </div>

                    {/* Received Message Bubble Circular Color Picker */}
                    <div className="flex flex-col items-center gap-2.5">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-4 h-4 rounded-full border border-black/15 dark:border-white/25 shrink-0"
                          style={{ backgroundColor: receivedBg }}
                        />
                        <span className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                          Received
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              presetId: 'custom',
                              receivedBubbleColor: null,
                            }))
                          }
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer ${
                            draft.receivedBubbleColor === null
                              ? 'bg-[#00A884]/15 border-[#00A884] text-[#00A884]'
                              : 'bg-slate-100 dark:bg-zinc-800 border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300'
                          }`}
                        >
                          Auto
                        </button>
                      </div>
                      <CircularColorPicker
                        size={136}
                        value={draft.receivedBubbleColor || (isAppDark ? '#202C33' : '#FFFFFF')}
                        onChange={(hex) =>
                          setDraft((prev) => ({
                            ...prev,
                            presetId: 'custom',
                            receivedBubbleColor: hex,
                          }))
                        }
                      />
                    </div>
                  </div>

                  {/* Message Text Size & Boldness */}
                  <div className="border-t border-slate-100 dark:border-white/10 pt-4 flex flex-col gap-4">
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="chat-theme-font-size"
                          className="text-xs font-bold text-slate-800 dark:text-zinc-100"
                        >
                          Text size
                        </label>
                        <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400 tabular-nums">
                          {previewFontSize}px
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 select-none">
                          A
                        </span>
                        <input
                          id="chat-theme-font-size"
                          type="range"
                          min={MESSAGE_FONT_SIZE_MIN}
                          max={MESSAGE_FONT_SIZE_MAX}
                          step={0.5}
                          value={previewFontSize}
                          onChange={(e) => {
                            const nextSize = parseFloat(e.target.value);
                            setDraft((prev) => ({
                              ...prev,
                              messageFontSize: nextSize,
                            }));
                          }}
                          className="flex-1 h-1.5 rounded-full appearance-none bg-slate-200 dark:bg-zinc-700 accent-[#00A884] cursor-pointer"
                        />
                        <span className="text-[18px] font-semibold text-slate-700 dark:text-zinc-200 select-none leading-none">
                          A
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <span className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                        Text boldness
                      </span>
                      <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-zinc-800/90">
                        {MESSAGE_FONT_WEIGHT_OPTIONS.map((opt) => {
                          const active = previewFontWeight === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                triggerHaptic('light');
                                setDraft((prev) => ({
                                  ...prev,
                                  messageFontWeight: opt.value,
                                }));
                              }}
                              style={{ fontWeight: opt.value }}
                              className={`py-2 px-1 rounded-lg text-[11px] transition-all cursor-pointer whitespace-nowrap ${
                                active
                                  ? 'bg-[#00A884] text-white shadow-sm'
                                  : 'text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* Doodle Pattern Toggle */}
                  <div className="flex items-center justify-between py-1">
                    <div>
                      <p className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                        Doodle Pattern
                      </p>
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

                  {/* My Saved Wallpapers */}
                  <div className="flex flex-col gap-2">
                    <p className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                      My Photos
                    </p>
                    <div className="grid grid-cols-3 gap-2.5">
                      {gallery.map((item) => {
                        const active =
                          draft.wallpaperType === 'image' && draft.wallpaperImageId === item.id;
                        return (
                          <div
                            key={item.id}
                            onClick={() => {
                              triggerHaptic('light');
                              setActiveSlideKey(`user:${item.id}`);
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

                  {/* Pre-saved Wallpapers */}
                  <div className="flex flex-col gap-2">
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

                  {/* Solid Colors & Gradients */}
                  <div className="flex flex-col gap-2">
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
                              setActiveSlideKey(`swatch:${sw.id}`);
                              setDraft((prev) => ({
                                ...prev,
                                presetId: 'custom',
                                wallpaperType: sw.type,
                                wallpaperColor: sw.value,
                                wallpaperImageId: null,
                                showDoodle: sw.showDoodle,
                              }));
                            }}
                            className={`h-12 rounded-xl relative overflow-hidden border-2 flex items-end p-1.5 cursor-pointer transition-transform active:scale-95 ${
                              active
                                ? 'border-[#00A884] ring-2 ring-[#00A884]/25'
                                : 'border-slate-200 dark:border-zinc-700'
                            }`}
                            style={swatchStyle}
                          >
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
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

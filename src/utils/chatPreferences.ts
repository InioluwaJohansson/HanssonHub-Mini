import { saveData, getData, STORES } from './db';

export interface ChatThemeConfig {
  presetId: string;
  sentBubbleColor: string;
  receivedBubbleColor: string | null; // null = default adaptive white/dark bubble
  wallpaperType: 'doodle' | 'solid' | 'gradient' | 'image';
  wallpaperColor: string;
  wallpaperImageId: string | null;
  wallpaperDim: number; // 0 to 0.65
  showDoodle: boolean;
  messageFontSize?: number; // px, 12 to 20
  messageFontWeight?: number; // 400 | 500 | 600 | 700
}

export const MESSAGE_FONT_SIZE_MIN = 12;
export const MESSAGE_FONT_SIZE_MAX = 20;
export const MESSAGE_FONT_WEIGHT_OPTIONS = [
  { value: 400, label: 'Regular' },
  { value: 500, label: 'Medium' },
  { value: 600, label: 'Semibold' },
  { value: 700, label: 'Bold' },
] as const;

export interface ChatThemePreset {
  id: string;
  name: string;
  sentBubbleColor: string;
  receivedBubbleColor: string;
  wallpaperType: 'doodle' | 'solid' | 'gradient';
  wallpaperColor: string;
  wallpaperDarkColor: string;
  showDoodle: boolean;
}

export interface WallpaperSwatch {
  id: string;
  name: string;
  type: 'doodle' | 'solid' | 'gradient';
  value: string;
  showDoodle: boolean;
}

export const CHAT_THEME_PRESETS: ChatThemePreset[] = [
  {
    id: 'whatsapp-classic',
    name: 'Classic',
    sentBubbleColor: '#00A884',
    receivedBubbleColor: '#FFFFFF',
    wallpaperType: 'doodle',
    wallpaperColor: '#EFEAE2',
    wallpaperDarkColor: '#0B141A',
    showDoodle: true,
  },
  {
    id: 'whatsapp-soft-green',
    name: 'Mint Mist',
    sentBubbleColor: '#D9FDD3',
    receivedBubbleColor: '#FFFFFF',
    wallpaperType: 'doodle',
    wallpaperColor: '#E8F3EC',
    wallpaperDarkColor: '#0B1A14',
    showDoodle: true,
  },
  {
    id: 'ocean-teal',
    name: 'Ocean',
    sentBubbleColor: '#0284C7',
    receivedBubbleColor: '#F0F9FF',
    wallpaperType: 'gradient',
    wallpaperColor: 'linear-gradient(160deg, #E0F2FE 0%, #BAE6FD 50%, #E0F2FE 100%)',
    wallpaperDarkColor: 'linear-gradient(160deg, #082F49 0%, #0C4A6E 100%)',
    showDoodle: true,
  },
  {
    id: 'violet-bloom',
    name: 'Lavender',
    sentBubbleColor: '#7C3AED',
    receivedBubbleColor: '#F5F3FF',
    wallpaperType: 'gradient',
    wallpaperColor: 'linear-gradient(160deg, #F5F3FF 0%, #EDE9FE 50%, #FCE7F3 100%)',
    wallpaperDarkColor: 'linear-gradient(160deg, #1E1B4B 0%, #2E1065 100%)',
    showDoodle: true,
  },
  {
    id: 'coral-sunset',
    name: 'Sunset',
    sentBubbleColor: '#EA580C',
    receivedBubbleColor: '#FFF7ED',
    wallpaperType: 'gradient',
    wallpaperColor: 'linear-gradient(160deg, #FFF7ED 0%, #FFEDD5 50%, #FEE2E2 100%)',
    wallpaperDarkColor: 'linear-gradient(160deg, #431407 0%, #7C2D12 100%)',
    showDoodle: false,
  },
  {
    id: 'rose-velvet',
    name: 'Blush',
    sentBubbleColor: '#DB2777',
    receivedBubbleColor: '#FDF2F8',
    wallpaperType: 'gradient',
    wallpaperColor: 'linear-gradient(160deg, #FDF2F8 0%, #FCE7F3 60%, #F5D0FE 100%)',
    wallpaperDarkColor: 'linear-gradient(160deg, #500724 0%, #3B0764 100%)',
    showDoodle: true,
  },
  {
    id: 'midnight-dusk',
    name: 'Midnight',
    sentBubbleColor: '#1F6FEB',
    receivedBubbleColor: '#1E293B',
    wallpaperType: 'gradient',
    wallpaperColor: 'linear-gradient(160deg, #0F172A 0%, #1E293B 100%)',
    wallpaperDarkColor: 'linear-gradient(160deg, #020617 0%, #0F172A 100%)',
    showDoodle: true,
  },
  {
    id: 'forest-pine',
    name: 'Forest',
    sentBubbleColor: '#15803D',
    receivedBubbleColor: '#F0FDF4',
    wallpaperType: 'solid',
    wallpaperColor: '#14281D',
    wallpaperDarkColor: '#0A1911',
    showDoodle: true,
  },
  {
    id: 'amber-sand',
    name: 'Sand',
    sentBubbleColor: '#B45309',
    receivedBubbleColor: '#FFFBEB',
    wallpaperType: 'solid',
    wallpaperColor: '#F5EFE0',
    wallpaperDarkColor: '#231C11',
    showDoodle: true,
  },
  {
    id: 'graphite-mono',
    name: 'Mono',
    sentBubbleColor: '#27272A',
    receivedBubbleColor: '#FFFFFF',
    wallpaperType: 'solid',
    wallpaperColor: '#E4E4E7',
    wallpaperDarkColor: '#121214',
    showDoodle: false,
  },
];

export const BUBBLE_COLOR_SWATCHES = [
  '#00A884', '#D9FDD3', '#16A34A', '#059669', '#0D9488',
  '#0284C7', '#2563EB', '#4F46E5', '#7C3AED', '#9333EA',
  '#DB2777', '#E11D48', '#EF4444', '#EA580C', '#F59E0B',
  '#EAB308', '#B45309', '#52525B', '#27272A', '#111827',
  '#FFFFFF', '#F3F4F6', '#E0F2FE', '#EDE9FE', '#FCE7F3',
  '#FEF3C7', '#1E293B', '#202C33', '#005C4B', '#312E81',
];

export const WALLPAPER_SWATCHES: WallpaperSwatch[] = [
  { id: 'classic-sand', name: 'Classic', type: 'doodle', value: '#EFEAE2', showDoodle: true },
  { id: 'dark-slate', name: 'Night', type: 'doodle', value: '#0B141A', showDoodle: true },
  { id: 'sky-grad', name: 'Sky', type: 'gradient', value: 'linear-gradient(160deg, #E0F2FE 0%, #BAE6FD 100%)', showDoodle: true },
  { id: 'mint-grad', name: 'Mint', type: 'gradient', value: 'linear-gradient(160deg, #DCFCE7 0%, #CCFBF1 100%)', showDoodle: true },
  { id: 'lav-grad', name: 'Lilac', type: 'gradient', value: 'linear-gradient(160deg, #F3E8FF 0%, #FCE7F3 100%)', showDoodle: true },
  { id: 'peach-grad', name: 'Peach', type: 'gradient', value: 'linear-gradient(160deg, #FFEDD5 0%, #FEE2E2 100%)', showDoodle: false },
  { id: 'aurora-grad', name: 'Aurora', type: 'gradient', value: 'linear-gradient(160deg, #0F172A 0%, #1E3A8A 50%, #0F766E 100%)', showDoodle: false },
  { id: 'dusk-grad', name: 'Dusk', type: 'gradient', value: 'linear-gradient(160deg, #1E1B4B 0%, #4C1D95 55%, #831843 100%)', showDoodle: false },
  { id: 'forest-solid', name: 'Pine', type: 'solid', value: '#14281D', showDoodle: true },
  { id: 'graphite-solid', name: 'Graphite', type: 'solid', value: '#27272A', showDoodle: true },
  { id: 'cream-solid', name: 'Cream', type: 'solid', value: '#F5EFE0', showDoodle: true },
  { id: 'ice-solid', name: 'Ice', type: 'solid', value: '#F1F5F9', showDoodle: false },
];

export interface PresavedWallpaper {
  id: string;
  name: string;
  category: 'Bright' | 'Dark' | 'Art';
  background: string; // CSS background shorthand (color / gradient / url)
  showDoodle: boolean;
}

const makeSvgBg = (svg: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(svg.trim())}")`;

export const PRESAVED_WALLPAPERS: PresavedWallpaper[] = [
  {
    id: 'preset_wp_classic_beige',
    name: 'Classic Light',
    category: 'Bright',
    background: '#EFEAE2',
    showDoodle: true,
  },
  {
    id: 'preset_wp_classic_dark',
    name: 'Classic Dark',
    category: 'Dark',
    background: '#0B141A',
    showDoodle: true,
  },
  {
    id: 'preset_wp_mountain_dusk',
    name: 'Dusk Peaks',
    category: 'Art',
    background: makeSvgBg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 640" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#1e1b4b"/><stop offset="45%" stop-color="#6d28d9"/><stop offset="78%" stop-color="#ec4899"/><stop offset="100%" stop-color="#fdba74"/></linearGradient></defs><rect width="360" height="640" fill="url(#sky)"/><circle cx="180" cy="300" r="56" fill="#fef3c7" opacity="0.88"/><path d="M0 440 L90 340 L170 420 L255 315 L360 410 L360 640 L0 640Z" fill="#312e81" opacity="0.78"/><path d="M0 495 L120 390 L220 480 L300 405 L360 465 L360 640 L0 640Z" fill="#1e1b4b" opacity="0.92"/><path d="M0 545 L100 485 L195 535 L290 470 L360 525 L360 640 L0 640Z" fill="#0f172a"/></svg>`),
    showDoodle: false,
  },
  {
    id: 'preset_wp_desert_dunes',
    name: 'Warm Dunes',
    category: 'Art',
    background: makeSvgBg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 640" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fde68a"/><stop offset="55%" stop-color="#fb923c"/><stop offset="100%" stop-color="#c2410c"/></linearGradient></defs><rect width="360" height="640" fill="url(#s)"/><circle cx="265" cy="195" r="44" fill="#fffbeb" opacity="0.85"/><path d="M0 370 Q120 300 220 375 T360 350 L360 640 L0 640Z" fill="#ea580c" opacity="0.72"/><path d="M0 455 Q110 395 215 460 T360 430 L360 640 L0 640Z" fill="#c2410c" opacity="0.85"/><path d="M0 535 Q130 485 245 545 T360 515 L360 640 L0 640Z" fill="#7c2d12"/></svg>`),
    showDoodle: false,
  },
  {
    id: 'preset_wp_ocean_waves',
    name: 'Ocean Drift',
    category: 'Art',
    background: makeSvgBg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 640" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="o" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#082f49"/><stop offset="55%" stop-color="#0369a1"/><stop offset="100%" stop-color="#0d9488"/></linearGradient></defs><rect width="360" height="640" fill="url(#o)"/><path d="M0 240 Q90 190 180 240 T360 230 L360 640 L0 640Z" fill="#0284c7" opacity="0.28"/><path d="M0 340 Q100 280 200 345 T360 325 L360 640 L0 640Z" fill="#0ea5e9" opacity="0.26"/><path d="M0 445 Q95 395 190 450 T360 420 L360 640 L0 640Z" fill="#2dd4bf" opacity="0.22"/><path d="M0 535 Q90 495 195 540 T360 520 L360 640 L0 640Z" fill="#042f2e" opacity="0.45"/></svg>`),
    showDoodle: false,
  },
  {
    id: 'preset_wp_botanical',
    name: 'Sage Leaves',
    category: 'Bright',
    background: makeSvgBg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 640" preserveAspectRatio="xMidYMid slice"><rect width="360" height="640" fill="#e6f0ea"/><g fill="#15803d" opacity="0.14"><ellipse cx="60" cy="110" rx="52" ry="22" transform="rotate(-35 60 110)"/><ellipse cx="305" cy="175" rx="60" ry="24" transform="rotate(28 305 175)"/><ellipse cx="95" cy="310" rx="66" ry="26" transform="rotate(-18 95 310)"/><ellipse cx="285" cy="435" rx="58" ry="22" transform="rotate(-42 285 435)"/><ellipse cx="75" cy="545" rx="70" ry="26" transform="rotate(20 75 545)"/></g><g stroke="#166534" stroke-width="2" opacity="0.18" fill="none"><path d="M-10 150 Q70 110 120 75"/><path d="M370 130 Q300 180 250 225"/><path d="M20 570 Q95 530 140 500"/></g></svg>`),
    showDoodle: false,
  },
  {
    id: 'preset_wp_midnight_stars',
    name: 'Starry Night',
    category: 'Dark',
    background: makeSvgBg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 640" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="n" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#020617"/><stop offset="60%" stop-color="#0f172a"/><stop offset="100%" stop-color="#1e293b"/></linearGradient></defs><rect width="360" height="640" fill="url(#n)"/><g fill="#e2e8f0"><circle cx="48" cy="70" r="1.4" opacity="0.7"/><circle cx="132" cy="110" r="1.1" opacity="0.5"/><circle cx="240" cy="64" r="1.8" opacity="0.8"/><circle cx="315" cy="145" r="1.2" opacity="0.6"/><circle cx="72" cy="210" r="1.6" opacity="0.5"/><circle cx="195" cy="190" r="1.1" opacity="0.7"/><circle cx="290" cy="270" r="1.4" opacity="0.6"/><circle cx="42" cy="340" r="1.2" opacity="0.5"/><circle cx="165" cy="325" r="1.8" opacity="0.75"/><circle cx="320" cy="405" r="1.3" opacity="0.6"/><circle cx="105" cy="465" r="1.5" opacity="0.45"/><circle cx="230" cy="510" r="1.2" opacity="0.6"/><circle cx="295" cy="575" r="1.6" opacity="0.45"/></g><circle cx="268" cy="130" r="24" fill="#f8fafc" opacity="0.16"/><path d="M268 112 A18 18 0 1 0 284 139 A14 14 0 1 1 268 112Z" fill="#e2e8f0" opacity="0.8"/></svg>`),
    showDoodle: false,
  },
  {
    id: 'preset_wp_lavender_silk',
    name: 'Lavender Silk',
    category: 'Bright',
    background: 'linear-gradient(155deg, #F5F3FF 0%, #E9D5FF 48%, #FCE7F3 100%)',
    showDoodle: true,
  },
  {
    id: 'preset_wp_aurora_dark',
    name: 'Dark Aurora',
    category: 'Dark',
    background: 'linear-gradient(160deg, #052E16 0%, #0F172A 46%, #1E1B4B 100%)',
    showDoodle: true,
  },
  {
    id: 'preset_wp_blush_geo',
    name: 'Blush Mist',
    category: 'Bright',
    background: 'linear-gradient(155deg, #FFF1F2 0%, #FFE4E6 50%, #FDE68A 120%)',
    showDoodle: true,
  },
];

export const getPresavedWallpaperById = (id: string | null | undefined): PresavedWallpaper | null => {
  if (!id) return null;
  return PRESAVED_WALLPAPERS.find((w) => w.id === id) || null;
};

const GLOBAL_THEME_KEY = 'chat_theme_global';
const OVERRIDES_KEY = 'chat_theme_overrides';
const GALLERY_KEY = 'chat_wallpaper_gallery';
const PINNED_KEY = 'pinned_chats';
const LAST_READ_KEY = 'chat_last_read_map';

export const DEFAULT_CHAT_THEME: ChatThemeConfig = {
  presetId: 'whatsapp-classic',
  sentBubbleColor: '#00A884',
  receivedBubbleColor: null,
  wallpaperType: 'doodle',
  wallpaperColor: '',
  wallpaperImageId: null,
  wallpaperDim: 0,
  showDoodle: true,
  messageFontSize: 14,
  messageFontWeight: 400,
};

export const DOODLE_BG_DATA_URL =
  'url("data:image/svg+xml,%3Csvg width=\'100\' height=\'100\' viewBox=\'0 0 100 100\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cpath d=\'M20,10 Q30,20 20,30 T20,50 Q10,60 20,70 T20,90\' fill=\'none\' stroke=\'%23000000\' stroke-width=\'1\' opacity=\'0.22\'/%3E%3Ccircle cx=\'50\' cy=\'50\' r=\'2\' fill=\'%23000000\' opacity=\'0.22\'/%3E%3Cpath d=\'M80,20 L90,10 M80,80 L90,90\' stroke=\'%23000000\' stroke-width=\'1\' opacity=\'0.22\'/%3E%3Cpath d=\'M45,22 h10 v7 h-10 z M15,78 l6,-5 l6,5\' fill=\'none\' stroke=\'%23000000\' stroke-width=\'0.9\' opacity=\'0.16\'/%3E%3C/svg%3E")';

// Determine whether text on a hex or rgb color background should be dark or light
export function isColorLight(color: string | null | undefined): boolean {
  if (!color) return true;
  const trimmed = color.trim();

  // Support rgb(...) / rgba(...)
  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
  if (rgbMatch) {
    const r = Math.min(255, parseInt(rgbMatch[1], 10));
    const g = Math.min(255, parseInt(rgbMatch[2], 10));
    const b = Math.min(255, parseInt(rgbMatch[3], 10));
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.57;
  }

  const cleaned = trimmed.replace('#', '');
  if (![3, 4, 6, 8].includes(cleaned.length)) return false;
  const base = cleaned.length <= 4 ? cleaned.slice(0, 3) : cleaned.slice(0, 6);
  const full =
    base.length === 3
      ? base.split('').map((c) => c + c).join('')
      : base;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (isNaN(r) || isNaN(g) || isNaN(b)) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.57;
}

export function getContrastTextColor(hex: string | null | undefined): string {
  return isColorLight(hex) ? '#111B21' : '#FFFFFF';
}

export function getGlobalChatTheme(): ChatThemeConfig {
  try {
    const raw = localStorage.getItem(GLOBAL_THEME_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_CHAT_THEME, ...parsed };
    }
  } catch {
    // ignore parse errors
  }
  const legacyColor = localStorage.getItem('chat_theme_color');
  if (legacyColor) {
    return { ...DEFAULT_CHAT_THEME, sentBubbleColor: legacyColor };
  }
  return { ...DEFAULT_CHAT_THEME };
}

export function setGlobalChatTheme(config: ChatThemeConfig) {
  localStorage.setItem(GLOBAL_THEME_KEY, JSON.stringify(config));
  localStorage.setItem('chat_theme_color', config.sentBubbleColor || '#00A884');
  window.dispatchEvent(new Event('chat_theme_updated'));
  window.dispatchEvent(new Event('storage'));
}

export function getAllChatThemeOverrides(): Record<string, ChatThemeConfig> {
  try {
    const raw = localStorage.getItem(OVERRIDES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function getChatThemeOverride(chatId: string | number | null | undefined): ChatThemeConfig | null {
  if (!chatId) return null;
  const all = getAllChatThemeOverrides();
  const entry = all[String(chatId)];
  return entry ? { ...DEFAULT_CHAT_THEME, ...entry } : null;
}

export function setChatThemeOverride(chatId: string | number, config: ChatThemeConfig) {
  const all = getAllChatThemeOverrides();
  all[String(chatId)] = { ...DEFAULT_CHAT_THEME, ...config };
  localStorage.setItem(OVERRIDES_KEY, JSON.stringify(all));
  window.dispatchEvent(new Event('chat_theme_updated'));
}

export function applyChatThemeToMultiple(chatIds: string[], config: ChatThemeConfig) {
  const all = getAllChatThemeOverrides();
  for (const id of chatIds) {
    all[String(id)] = { ...DEFAULT_CHAT_THEME, ...config };
  }
  localStorage.setItem(OVERRIDES_KEY, JSON.stringify(all));
  window.dispatchEvent(new Event('chat_theme_updated'));
}

export function clearChatThemeOverride(chatId: string | number) {
  const all = getAllChatThemeOverrides();
  delete all[String(chatId)];
  localStorage.setItem(OVERRIDES_KEY, JSON.stringify(all));
  window.dispatchEvent(new Event('chat_theme_updated'));
}

export function resolveChatTheme(chatId?: string | number | null): ChatThemeConfig {
  if (chatId) {
    const override = getChatThemeOverride(chatId);
    if (override) return override;
  }
  return getGlobalChatTheme();
}

// Wallpaper gallery stored in IndexedDB STORES.SETTINGS
export function getWallpaperGalleryIds(): string[] {
  try {
    const raw = localStorage.getItem(GALLERY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveWallpaperImage(dataUrl: string): Promise<string> {
  const id = `wp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  await saveData(STORES.SETTINGS, { key: id, dataUrl, createdAt: Date.now() });
  const ids = getWallpaperGalleryIds().filter((existing) => existing !== id);
  ids.unshift(id);
  localStorage.setItem(GALLERY_KEY, JSON.stringify(ids.slice(0, 18)));
  window.dispatchEvent(new Event('chat_theme_updated'));
  return id;
}

export async function getWallpaperImage(id: string | null | undefined): Promise<string | null> {
  if (!id) return null;
  try {
    const rec: any = await getData(STORES.SETTINGS, id);
    return rec?.dataUrl || null;
  } catch {
    return null;
  }
}

export async function removeWallpaperImageFromGallery(id: string): Promise<void> {
  const ids = getWallpaperGalleryIds().filter((existing) => existing !== id);
  localStorage.setItem(GALLERY_KEY, JSON.stringify(ids));
  window.dispatchEvent(new Event('chat_theme_updated'));
}

export function compressImageFileToDataUrl(file: File, maxDim = 1280, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

// Pinned Chats helpers
export function getPinnedChatIds(): string[] {
  try {
    const raw = localStorage.getItem(PINNED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function isChatPinned(chatId: string | number): boolean {
  return getPinnedChatIds().includes(String(chatId));
}

export function togglePinChat(chatId: string | number): boolean {
  const id = String(chatId);
  const current = getPinnedChatIds();
  let next: string[];
  let nowPinned: boolean;
  if (current.includes(id)) {
    next = current.filter((x) => x !== id);
    nowPinned = false;
  } else {
    next = [id, ...current];
    nowPinned = true;
  }
  localStorage.setItem(PINNED_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event('chat_pins_updated'));
  return nowPinned;
}

// Local last-read tracking for accurate unread badges
export function getChatLastReadMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LAST_READ_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function getChatLastRead(chatId: string | number | null | undefined): string | null {
  if (!chatId) return null;
  const map = getChatLastReadMap();
  return map[String(chatId)] || null;
}

export function setChatLastRead(chatId: string | number, isoDate?: string) {
  const map = getChatLastReadMap();
  map[String(chatId)] = isoDate || new Date().toISOString();
  localStorage.setItem(LAST_READ_KEY, JSON.stringify(map));
}

export function computeEffectiveLastReadTime(
  chatId: string | number,
  participants: any[] | undefined,
  currentUserId: number,
  parseDate: (raw: any) => Date
): number {
  const myParticipant = (participants || []).find(
    (p: any) => Number(p.personId || p.PersonId || p.id || p.Id) === Number(currentUserId)
  );
  const serverReadRaw = myParticipant?.lastReadAt || myParticipant?.LastReadAt || null;
  const localReadRaw = getChatLastRead(chatId);
  const serverMs = serverReadRaw ? parseDate(serverReadRaw).getTime() : 0;
  const localMs = localReadRaw ? parseDate(localReadRaw).getTime() : 0;
  return Math.max(
    isNaN(serverMs) ? 0 : serverMs,
    isNaN(localMs) ? 0 : localMs
  );
}

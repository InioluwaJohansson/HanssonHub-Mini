import { saveData, getData, STORES } from './db';

export interface KeyboardThemeConfig {
  id: string;
  name: string;
  kind: 'default' | 'color' | 'gradient' | 'image';
  boardBg: string;
  boardDarkBg?: string;
  keyBg: string;
  keyDarkBg?: string;
  specialKeyBg: string;
  specialKeyDarkBg?: string;
  accentBg: string;
  accentDarkBg?: string;
  accentText: string;
  accentDarkText?: string;
  keyText: string;
  keyDarkText?: string;
  mutedText: string;
  mutedDarkText?: string;
  backgroundImageId?: string | null;
  overlayDim?: number; // 0 to 0.75
  keyOpacity?: number; // 0.3 to 0.95
}

export const DEFAULT_KEYBOARD_THEME: KeyboardThemeConfig = {
  id: 'default',
  name: 'Default',
  kind: 'default',
  boardBg: '#eceff4',
  boardDarkBg: '#1f2024',
  keyBg: '#ffffff',
  keyDarkBg: '#323438',
  specialKeyBg: '#d3dbe6',
  specialKeyDarkBg: '#44474e',
  accentBg: '#c2e7ff',
  accentDarkBg: '#a8c7fa',
  accentText: '#001d35',
  accentDarkText: '#062e6f',
  keyText: '#1f1f1f',
  keyDarkText: '#e3e3e3',
  mutedText: '#5f6368',
  mutedDarkText: '#9aa0a6',
};

export const KEYBOARD_THEME_PRESETS: KeyboardThemeConfig[] = [
  DEFAULT_KEYBOARD_THEME,
  {
    id: 'gboard-sky',
    name: 'Sky Blue',
    kind: 'color',
    boardBg: '#e1effe',
    boardDarkBg: '#0f2744',
    keyBg: '#ffffff',
    keyDarkBg: '#1b3b63',
    specialKeyBg: '#c5ddf9',
    specialKeyDarkBg: '#274d7d',
    accentBg: '#1a73e8',
    accentDarkBg: '#8ab4f8',
    accentText: '#ffffff',
    accentDarkText: '#062e6f',
    keyText: '#0d253f',
    keyDarkText: '#eaf2ff',
    mutedText: '#496588',
    mutedDarkText: '#9ab7db',
  },
  {
    id: 'gboard-mint',
    name: 'Mint Sage',
    kind: 'color',
    boardBg: '#dff3ea',
    boardDarkBg: '#0e2920',
    keyBg: '#ffffff',
    keyDarkBg: '#194033',
    specialKeyBg: '#bfe3d3',
    specialKeyDarkBg: '#245745',
    accentBg: '#00a884',
    accentDarkBg: '#5eead4',
    accentText: '#ffffff',
    accentDarkText: '#042f2e',
    keyText: '#0f2b22',
    keyDarkText: '#e6faf3',
    mutedText: '#476b5e',
    mutedDarkText: '#99cbb9',
  },
  {
    id: 'gboard-lavender',
    name: 'Lavender',
    kind: 'color',
    boardBg: '#ede9fe',
    boardDarkBg: '#1f1638',
    keyBg: '#ffffff',
    keyDarkBg: '#2f2452',
    specialKeyBg: '#d8cef9',
    specialKeyDarkBg: '#3e306a',
    accentBg: '#7c3aed',
    accentDarkBg: '#c4b5fd',
    accentText: '#ffffff',
    accentDarkText: '#2e1065',
    keyText: '#241645',
    keyDarkText: '#f3efff',
    mutedText: '#5e5082',
    mutedDarkText: '#b5a7db',
  },
  {
    id: 'gboard-rose',
    name: 'Blush Rose',
    kind: 'color',
    boardBg: '#fce7f3',
    boardDarkBg: '#331224',
    keyBg: '#ffffff',
    keyDarkBg: '#4c1d37',
    specialKeyBg: '#f6cbe2',
    specialKeyDarkBg: '#612747',
    accentBg: '#db2777',
    accentDarkBg: '#f9a8d4',
    accentText: '#ffffff',
    accentDarkText: '#500724',
    keyText: '#3d1128',
    keyDarkText: '#fdf2f8',
    mutedText: '#7a4562',
    mutedDarkText: '#d99cbe',
  },
  {
    id: 'gboard-amber',
    name: 'Warm Sand',
    kind: 'color',
    boardBg: '#fef3c7',
    boardDarkBg: '#2b1e0a',
    keyBg: '#fffdf7',
    keyDarkBg: '#422e12',
    specialKeyBg: '#f6df98',
    specialKeyDarkBg: '#573e1a',
    accentBg: '#d97706',
    accentDarkBg: '#fcd34d',
    accentText: '#ffffff',
    accentDarkText: '#451a03',
    keyText: '#3b2406',
    keyDarkText: '#fef9e7',
    mutedText: '#7c5d2c',
    mutedDarkText: '#d6ba84',
  },
  {
    id: 'gboard-amoled',
    name: 'AMOLED Dark',
    kind: 'color',
    boardBg: '#09090b',
    boardDarkBg: '#09090b',
    keyBg: '#1c1c21',
    keyDarkBg: '#1c1c21',
    specialKeyBg: '#2b2b32',
    specialKeyDarkBg: '#2b2b32',
    accentBg: '#e4e4e7',
    accentDarkBg: '#e4e4e7',
    accentText: '#09090b',
    accentDarkText: '#09090b',
    keyText: '#f4f4f5',
    keyDarkText: '#f4f4f5',
    mutedText: '#a1a1aa',
    mutedDarkText: '#a1a1aa',
  },
  {
    id: 'gboard-ocean-grad',
    name: 'Ocean Wave',
    kind: 'gradient',
    boardBg: 'linear-gradient(145deg, #0c4a6e 0%, #0369a1 52%, #0d9488 100%)',
    boardDarkBg: 'linear-gradient(145deg, #082f49 0%, #0c4a6e 55%, #115e59 100%)',
    keyBg: 'rgba(255,255,255,0.18)',
    keyDarkBg: 'rgba(255,255,255,0.16)',
    specialKeyBg: 'rgba(255,255,255,0.28)',
    specialKeyDarkBg: 'rgba(255,255,255,0.25)',
    accentBg: '#38bdf8',
    accentDarkBg: '#38bdf8',
    accentText: '#082f49',
    accentDarkText: '#082f49',
    keyText: '#ffffff',
    keyDarkText: '#ffffff',
    mutedText: 'rgba(255,255,255,0.78)',
    mutedDarkText: 'rgba(255,255,255,0.78)',
  },
  {
    id: 'gboard-sunset-grad',
    name: 'Sunset',
    kind: 'gradient',
    boardBg: 'linear-gradient(145deg, #4c1d95 0%, #be185d 55%, #ea580c 100%)',
    boardDarkBg: 'linear-gradient(145deg, #2e1065 0%, #831843 55%, #9a3412 100%)',
    keyBg: 'rgba(255,255,255,0.18)',
    keyDarkBg: 'rgba(255,255,255,0.16)',
    specialKeyBg: 'rgba(255,255,255,0.28)',
    specialKeyDarkBg: 'rgba(255,255,255,0.24)',
    accentBg: '#fde68a',
    accentDarkBg: '#fde68a',
    accentText: '#431407',
    accentDarkText: '#431407',
    keyText: '#ffffff',
    keyDarkText: '#ffffff',
    mutedText: 'rgba(255,255,255,0.78)',
    mutedDarkText: 'rgba(255,255,255,0.78)',
  },
  {
    id: 'gboard-aurora-grad',
    name: 'Aurora',
    kind: 'gradient',
    boardBg: 'linear-gradient(145deg, #052e16 0%, #0f172a 50%, #312e81 100%)',
    boardDarkBg: 'linear-gradient(145deg, #022c22 0%, #090d16 55%, #1e1b4b 100%)',
    keyBg: 'rgba(255,255,255,0.16)',
    keyDarkBg: 'rgba(255,255,255,0.15)',
    specialKeyBg: 'rgba(255,255,255,0.25)',
    specialKeyDarkBg: 'rgba(255,255,255,0.23)',
    accentBg: '#34d399',
    accentDarkBg: '#34d399',
    accentText: '#022c22',
    accentDarkText: '#022c22',
    keyText: '#ffffff',
    keyDarkText: '#ffffff',
    mutedText: 'rgba(255,255,255,0.75)',
    mutedDarkText: 'rgba(255,255,255,0.75)',
  },
];

const KEYBOARD_ACTIVE_THEME_KEY = 'in_app_keyboard_theme';
const KEYBOARD_CUSTOM_THEMES_KEY = 'in_app_keyboard_custom_themes';

export function getStoredKeyboardTheme(): KeyboardThemeConfig {
  try {
    const raw = localStorage.getItem(KEYBOARD_ACTIVE_THEME_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.id) {
        return { ...DEFAULT_KEYBOARD_THEME, ...parsed };
      }
    }
  } catch {}
  return DEFAULT_KEYBOARD_THEME;
}

export function storeKeyboardTheme(theme: KeyboardThemeConfig) {
  try {
    localStorage.setItem(KEYBOARD_ACTIVE_THEME_KEY, JSON.stringify(theme));
  } catch {}
}

export function getCustomKeyboardThemes(): KeyboardThemeConfig[] {
  try {
    const raw = localStorage.getItem(KEYBOARD_CUSTOM_THEMES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomKeyboardThemes(list: KeyboardThemeConfig[]) {
  try {
    localStorage.setItem(KEYBOARD_CUSTOM_THEMES_KEY, JSON.stringify(list));
  } catch {}
}

export async function saveKeyboardThemeImage(dataUrl: string): Promise<string> {
  const id = `kb_bg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  await saveData(STORES.SETTINGS, { key: id, dataUrl, createdAt: Date.now() });
  return id;
}

export async function getKeyboardThemeImage(id: string | null | undefined): Promise<string | null> {
  if (!id) return null;
  try {
    const rec: any = await getData(STORES.SETTINGS, id);
    return rec?.dataUrl || null;
  } catch {
    return null;
  }
}

export function buildCustomColorKeyboardTheme(hexColor: string, name = 'Custom Color'): KeyboardThemeConfig {
  const cleaned = hexColor.replace('#', '');
  const r = parseInt(cleaned.slice(0, 2), 16) || 0;
  const g = parseInt(cleaned.slice(2, 4), 16) || 0;
  const b = parseInt(cleaned.slice(4, 6), 16) || 0;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const isLight = lum > 0.57;

  return {
    id: `kb_custom_color_${Date.now()}`,
    name,
    kind: 'color',
    boardBg: hexColor,
    boardDarkBg: hexColor,
    keyBg: isLight ? 'rgba(255,255,255,0.88)' : 'rgba(255,255,255,0.18)',
    keyDarkBg: isLight ? 'rgba(255,255,255,0.88)' : 'rgba(255,255,255,0.18)',
    specialKeyBg: isLight ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.28)',
    specialKeyDarkBg: isLight ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.28)',
    accentBg: isLight ? '#1a73e8' : '#a8c7fa',
    accentDarkBg: isLight ? '#1a73e8' : '#a8c7fa',
    accentText: isLight ? '#ffffff' : '#062e6f',
    accentDarkText: isLight ? '#ffffff' : '#062e6f',
    keyText: isLight ? '#1f1f1f' : '#ffffff',
    keyDarkText: isLight ? '#1f1f1f' : '#ffffff',
    mutedText: isLight ? '#4a5568' : 'rgba(255,255,255,0.78)',
    mutedDarkText: isLight ? '#4a5568' : 'rgba(255,255,255,0.78)',
  };
}

export function buildPhotoKeyboardTheme(
  imageId: string,
  overlayDim = 0.35,
  keyOpacity = 0.42,
  name = 'Custom Photo'
): KeyboardThemeConfig {
  const safeOp = Math.max(0.18, Math.min(0.85, keyOpacity));
  return {
    id: `kb_custom_photo_${Date.now()}`,
    name,
    kind: 'image',
    boardBg: '#18181b',
    boardDarkBg: '#18181b',
    keyBg: `rgba(24, 24, 27, ${safeOp.toFixed(2)})`,
    keyDarkBg: `rgba(24, 24, 27, ${safeOp.toFixed(2)})`,
    specialKeyBg: `rgba(39, 39, 42, ${Math.min(0.92, safeOp + 0.14).toFixed(2)})`,
    specialKeyDarkBg: `rgba(39, 39, 42, ${Math.min(0.92, safeOp + 0.14).toFixed(2)})`,
    accentBg: '#a8c7fa',
    accentDarkBg: '#a8c7fa',
    accentText: '#062e6f',
    accentDarkText: '#062e6f',
    keyText: '#ffffff',
    keyDarkText: '#ffffff',
    mutedText: 'rgba(255,255,255,0.82)',
    mutedDarkText: 'rgba(255,255,255,0.82)',
    backgroundImageId: imageId,
    overlayDim,
    keyOpacity: safeOp,
  };
}

// Crop/resize a user-picked image into a crisp keyboard-proportioned JPEG data URL
export function renderCroppedKeyboardPhoto(
  imgEl: HTMLImageElement,
  zoom: number,
  panX: number, // -1 to 1 normalized pan within available overflow
  panY: number, // -1 to 1 normalized pan within available overflow
  outWidth = 860,
  outHeight = 560
): string {
  const canvas = document.createElement('canvas');
  canvas.width = outWidth;
  canvas.height = outHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return imgEl.src;

  const imgRatio = imgEl.naturalWidth / Math.max(1, imgEl.naturalHeight);
  const frameRatio = outWidth / outHeight;

  let baseDrawW: number;
  let baseDrawH: number;
  if (imgRatio > frameRatio) {
    baseDrawH = outHeight;
    baseDrawW = baseDrawH * imgRatio;
  } else {
    baseDrawW = outWidth;
    baseDrawH = baseDrawW / imgRatio;
  }

  const drawW = baseDrawW * zoom;
  const drawH = baseDrawH * zoom;
  const maxOffsetX = Math.max(0, (drawW - outWidth) / 2);
  const maxOffsetY = Math.max(0, (drawH - outHeight) / 2);

  const drawX = (outWidth - drawW) / 2 + panX * maxOffsetX;
  const drawY = (outHeight - drawH) / 2 + panY * maxOffsetY;

  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, outWidth, outHeight);
  ctx.drawImage(imgEl, drawX, drawY, drawW, drawH);

  return canvas.toDataURL('image/jpeg', 0.86);
}

import { notifyHostHaptic } from './mobileBridge';

export type HapticType = 
  | 'light' 
  | 'medium' 
  | 'heavy' 
  | 'lock'
  | 'unlock'
  | 'send'
  | 'messageSent'
  | 'success' 
  | 'warning' 
  | 'error'
  | 'incoming' 
  | 'call'
  | 'action'
  | 'destructive'
  | 'selection';

export type HapticPatternPreset = 'standard' | 'crisp' | 'strong' | 'double' | 'sos' | 'off';

export interface HapticPatternOption {
  id: HapticPatternPreset;
  label: string;
  description: string;
  pattern: number[];
}

export const HAPTIC_PATTERN_PRESETS: HapticPatternOption[] = [
  { id: 'standard', label: 'Standard', description: 'Balanced pulse', pattern: [100, 50, 100] },
  { id: 'crisp', label: 'Crisp', description: 'Short light tap', pattern: [25, 35, 25] },
  { id: 'strong', label: 'Strong', description: 'Firm long buzz', pattern: [180, 70, 180] },
  { id: 'double', label: 'Double Tap', description: 'Quick twin pulse', pattern: [50, 45, 50] },
  { id: 'sos', label: 'Alert Burst', description: 'Triple urgent pulse', pattern: [60, 40, 60, 40, 110] },
  { id: 'off', label: 'Off', description: 'Disable vibration', pattern: [] },
];

const HAPTIC_PRESET_KEY = 'haptic_pattern_preset';

export const getHapticPatternPreset = (): HapticPatternPreset => {
  if (typeof window === 'undefined') return 'standard';
  const stored = localStorage.getItem(HAPTIC_PRESET_KEY);
  if (stored && HAPTIC_PATTERN_PRESETS.some(p => p.id === stored)) {
    return stored as HapticPatternPreset;
  }
  return 'standard';
};

export const setHapticPatternPreset = (preset: HapticPatternPreset) => {
  if (typeof window === 'undefined') return;
  localStorage.setItem(HAPTIC_PRESET_KEY, preset);
  window.dispatchEvent(new Event('haptic_preset_changed'));
};

export const previewHapticPattern = (preset: HapticPatternPreset): boolean => {
  if (preset === 'off' || !isHapticSupported()) return false;
  const option = HAPTIC_PATTERN_PRESETS.find(p => p.id === preset);
  if (!option || option.pattern.length === 0) return false;
  try {
    return navigator.vibrate(option.pattern);
  } catch {
    return false;
  }
};

/**
 * Trigger vibration haptic feedback using the Web Vibration API when supported by the device.
 * Also forwards haptic cues to a native mobile host bridge when embedded in a WebView.
 * Respects the user's selected vibration pattern preset.
 */
export const triggerHaptic = (type: HapticType = 'light') => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return;
  }

  const preset = getHapticPatternPreset();
  if (preset === 'off') return;

  notifyHostHaptic(type);

  if (typeof navigator.vibrate !== 'function') {
    return;
  }

  const presetOption = HAPTIC_PATTERN_PRESETS.find(p => p.id === preset);
  const scale = preset === 'crisp' ? 0.65 : preset === 'strong' ? 1.35 : 1;
  const scaled = (ms: number) => Math.max(10, Math.round(ms * scale));

  try {
    switch (type) {
      case 'incoming':
      case 'call':
        navigator.vibrate(presetOption?.pattern?.length ? presetOption.pattern : [100, 50, 100]);
        break;

      case 'lock':
        navigator.vibrate([scaled(50), 40, scaled(60)]);
        break;

      case 'unlock':
        navigator.vibrate([scaled(30), 30, scaled(45)]);
        break;

      case 'send':
      case 'messageSent':
        navigator.vibrate([scaled(25), 30, scaled(35)]);
        break;

      case 'action':
        if (preset === 'double' || preset === 'sos' || preset === 'strong') {
          navigator.vibrate(presetOption?.pattern || [40, 30, 40, 30, 60]);
        } else {
          navigator.vibrate([scaled(40), 30, scaled(40), 30, scaled(60)]);
        }
        break;

      case 'destructive':
        navigator.vibrate([scaled(60), 40, scaled(60)]);
        break;

      case 'success':
        navigator.vibrate([scaled(35), 45, scaled(55)]);
        break;

      case 'warning':
      case 'error':
        if (preset === 'sos' || preset === 'strong' || preset === 'double') {
          navigator.vibrate(presetOption?.pattern || [50, 40, 50, 40, 50]);
        } else {
          navigator.vibrate([scaled(50), 40, scaled(50), 40, scaled(50)]);
        }
        break;

      case 'heavy':
        navigator.vibrate(scaled(65));
        break;

      case 'medium':
        navigator.vibrate(scaled(35));
        break;

      case 'light':
      case 'selection':
      default:
        navigator.vibrate(scaled(15));
        break;
    }
  } catch (e) {
    // Ignore vibration errors if blocked by browser autoplay/security policy or device settings
  }
};

/**
 * Check if the device/browser supports the Vibration API
 */
export const isHapticSupported = (): boolean => {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
};

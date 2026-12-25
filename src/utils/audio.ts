
export type NotificationSoundPreset = 'pop' | 'chime' | 'bell' | 'pulse' | 'alert' | 'silent';

export interface NotificationSoundOption {
  id: NotificationSoundPreset;
  label: string;
  description: string;
}

export const NOTIFICATION_SOUND_PRESETS: NotificationSoundOption[] = [
  { id: 'pop', label: 'Soft Pop', description: 'Short crisp tone' },
  { id: 'chime', label: 'Chime', description: 'Warm two-note rise' },
  { id: 'bell', label: 'Bell', description: 'Clear harmonic ring' },
  { id: 'pulse', label: 'Double Ping', description: 'Security dual tap' },
  { id: 'alert', label: 'Alert Siren', description: 'Urgent three-tone' },
  { id: 'silent', label: 'Silent', description: 'Visual alerts only' },
];

const SOUND_PRESET_KEY = 'notification_sound_preset';

export const getNotificationSoundPreset = (): NotificationSoundPreset => {
  if (typeof window === 'undefined') return 'pop';
  const stored = localStorage.getItem(SOUND_PRESET_KEY);
  if (stored && NOTIFICATION_SOUND_PRESETS.some(p => p.id === stored)) {
    return stored as NotificationSoundPreset;
  }
  return 'pop';
};

export const setNotificationSoundPreset = (preset: NotificationSoundPreset) => {
  if (typeof window === 'undefined') return;
  localStorage.setItem(SOUND_PRESET_KEY, preset);
  window.dispatchEvent(new Event('sound_preset_changed'));
};

let sharedAudioCtx: AudioContext | null = null;
let currentlyPlaying: HTMLAudioElement | null = null;
let recordingSoundPlayed = false;

const getAudioContext = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  const AudioCtxCtor = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtxCtor) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtxCtor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
};

export const setCurrentlyPlaying = (audio: HTMLAudioElement | null) => {
  currentlyPlaying = audio;
};

export const pauseAllAudio = () => {
  if (currentlyPlaying) {
    currentlyPlaying.pause();
    currentlyPlaying = null;
  }
};

export const stopAllSounds = () => {
  stopRinging();
  pauseAllAudio();
};

const playTone = (
  ctx: AudioContext,
  frequency: number,
  startOffset: number,
  duration: number,
  peakGain: number,
  type: OscillatorType = 'sine',
  endFrequency?: number
) => {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);

  const startTime = ctx.currentTime + startOffset;
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, startTime);
  if (endFrequency !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(endFrequency, startTime + duration);
  }
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.01);
};

export const previewNotificationSound = (preset: NotificationSoundPreset) => {
  if (preset === 'silent') return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    switch (preset) {
      case 'chime':
        playTone(ctx, 1046.5, 0, 0.16, 0.35, 'sine');
        playTone(ctx, 1318.5, 0.12, 0.28, 0.38, 'sine');
        break;
      case 'bell':
        playTone(ctx, 880, 0, 0.42, 0.34, 'sine');
        playTone(ctx, 1760, 0, 0.24, 0.14, 'triangle');
        break;
      case 'pulse':
        playTone(ctx, 740, 0, 0.09, 0.36, 'sine');
        playTone(ctx, 740, 0.13, 0.09, 0.36, 'sine');
        break;
      case 'alert':
        playTone(ctx, 920, 0, 0.11, 0.34, 'triangle');
        playTone(ctx, 1180, 0.13, 0.11, 0.36, 'triangle');
        playTone(ctx, 920, 0.26, 0.15, 0.34, 'triangle');
        break;
      case 'pop':
      default:
        playTone(ctx, 800, 0, 0.06, 0.48, 'sine');
        break;
    }
  } catch (e) {
    console.warn('Sound playback failed:', e);
  }
};

export const playNotificationSound = (type: 'messageReceived' | 'messageSent' | 'typingKeyStroke' | 'recording') => {
  if (localStorage.getItem('sounds_enabled') === 'false') return;

  if (type === 'recording') {
    if (recordingSoundPlayed) return;
    recordingSoundPlayed = true;
    setTimeout(() => { recordingSoundPlayed = false; }, 2000);
  }

  if (type === 'messageReceived') {
    previewNotificationSound(getNotificationSoundPreset());
    return;
  }

  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (type === 'messageSent') {
      playTone(ctx, 1200, 0, 0.05, 0.45, 'sine');
    } else if (type === 'typingKeyStroke') {
      [0, 0.05, 0.1].forEach(delay => {
        playTone(ctx, 1000, delay, 0.03, 0.22, 'square');
      });
    } else if (type === 'recording') {
      playTone(ctx, 800, 0, 0.2, 0.55, 'sine', 1200);
    }
  } catch (e) {
    console.warn('Notification sound failed:', e);
  }
};

let ringingInterval: any = null;

export const startRinging = () => {
  if (localStorage.getItem('sounds_enabled') === 'false') return;
  if (ringingInterval) return;

  const playRing = () => {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(440, ctx.currentTime);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(480, ctx.currentTime);

      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 1.2);

      osc1.start();
      osc2.start();
      osc1.stop(ctx.currentTime + 1.2);
      osc2.stop(ctx.currentTime + 1.2);
    } catch (e) {
      console.warn("Ringing playback failed", e);
    }
  };

  playRing();
  ringingInterval = setInterval(playRing, 2000);
};

export const stopRinging = () => {
  if (ringingInterval) {
    clearInterval(ringingInterval);
    ringingInterval = null;
  }
};

export const playCallConnectSound = () => {
  if (localStorage.getItem('sounds_enabled') === 'false') return;
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.type = 'sine';
    const time = ctx.currentTime;
    osc.frequency.setValueAtTime(600, time);
    osc.frequency.exponentialRampToValueAtTime(900, time + 0.15);
    gain.gain.setValueAtTime(0.4, time);
    gain.gain.exponentialRampToValueAtTime(0.01, time + 0.2);

    osc.start();
    osc.stop(time + 0.2);
  } catch (e) {}
};

export const playCallDisconnectSound = () => {
  if (localStorage.getItem('sounds_enabled') === 'false') return;
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.type = 'sine';
    const time = ctx.currentTime;
    osc.frequency.setValueAtTime(800, time);
    osc.frequency.exponentialRampToValueAtTime(400, time + 0.25);
    gain.gain.setValueAtTime(0.4, time);
    gain.gain.exponentialRampToValueAtTime(0.01, time + 0.3);

    osc.start();
    osc.stop(time + 0.3);
  } catch (e) {}
};


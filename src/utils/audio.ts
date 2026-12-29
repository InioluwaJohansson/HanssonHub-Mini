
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
  stopOutgoingRingback();
  stopReconnectingSound();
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
  gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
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

// Soft harmonic marimba/harp incoming ringtone pattern
const playSoftBellNote = (ctx: AudioContext, freq: number, offset: number, duration: number, volume: number) => {
  playTone(ctx, freq, offset, duration, volume, 'sine');
  playTone(ctx, freq * 2, offset, duration * 0.55, volume * 0.22, 'triangle');
  playTone(ctx, freq * 3, offset, duration * 0.25, volume * 0.06, 'sine');
};

let ringingInterval: any = null;
let outgoingRingbackInterval: any = null;
let reconnectingInterval: any = null;

export const startRinging = () => {
  if (localStorage.getItem('sounds_enabled') === 'false') return;
  stopOutgoingRingback();
  if (ringingInterval) return;

  const playIncomingMelody = () => {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      // Warm modern messenger arpeggio: C5 -> E5 -> G5 -> E5 -> C6 -> G5
      const notes = [
        { f: 523.25, t: 0.0, d: 0.34, v: 0.18 },
        { f: 659.25, t: 0.14, d: 0.34, v: 0.19 },
        { f: 783.99, t: 0.28, d: 0.38, v: 0.2 },
        { f: 987.77, t: 0.44, d: 0.48, v: 0.18 },
        { f: 783.99, t: 0.72, d: 0.34, v: 0.15 },
        { f: 1046.5, t: 0.9, d: 0.65, v: 0.2 },
      ];
      for (const n of notes) {
        playSoftBellNote(ctx, n.f, n.t, n.d, n.v);
      }
    } catch (e) {
      console.warn('Ringing playback failed', e);
    }
  };

  playIncomingMelody();
  ringingInterval = setInterval(playIncomingMelody, 3000);
};

export const stopRinging = () => {
  if (ringingInterval) {
    clearInterval(ringingInterval);
    ringingInterval = null;
  }
  stopOutgoingRingback();
};

/**
 * Calm modern messenger outgoing ringback tone (distinct from incoming ringtone).
 */
export const startOutgoingRingback = () => {
  if (localStorage.getItem('sounds_enabled') === 'false') return;
  if (outgoingRingbackInterval) return;

  const playRingback = () => {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const startTime = ctx.currentTime;
      const duration = 0.95;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1150, startTime);

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(425, startTime);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(465, startTime);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(0.09, startTime + 0.06);
      gain.gain.setValueAtTime(0.09, startTime + duration - 0.14);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      osc1.start(startTime);
      osc2.start(startTime);
      osc1.stop(startTime + duration + 0.02);
      osc2.stop(startTime + duration + 0.02);
    } catch (e) {
      console.warn('Outgoing ringback failed', e);
    }
  };

  playRingback();
  outgoingRingbackInterval = setInterval(playRingback, 3400);
};

export const stopOutgoingRingback = () => {
  if (outgoingRingbackInterval) {
    clearInterval(outgoingRingbackInterval);
    outgoingRingbackInterval = null;
  }
};

/**
 * WhatsApp-style soft repeating double-pulse tone played during call connection issues / reconnecting.
 */
export const startReconnectingSound = () => {
  if (localStorage.getItem('sounds_enabled') === 'false') return;
  if (reconnectingInterval) return;

  const playPulsePair = () => {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const emitSoftPulse = (offset: number, freq: number) => {
        const startTime = ctx.currentTime + offset;
        const duration = 0.16;

        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(980, startTime);

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startTime);
        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(freq * 1.5, startTime);

        const overtoneGain = ctx.createGain();
        overtoneGain.gain.setValueAtTime(0.18, startTime);

        osc.connect(filter);
        overtone.connect(overtoneGain);
        overtoneGain.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);

        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(0.14, startTime + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        osc.start(startTime);
        overtone.start(startTime);
        osc.stop(startTime + duration + 0.02);
        overtone.stop(startTime + duration + 0.02);
      };

      // Signature soft muffled WhatsApp reconnecting double-beep
      emitSoftPulse(0, 440);
      emitSoftPulse(0.24, 392);
    } catch (e) {
      console.warn('Reconnecting sound failed', e);
    }
  };

  playPulsePair();
  reconnectingInterval = setInterval(playPulsePair, 2600);
};

export const stopReconnectingSound = () => {
  if (reconnectingInterval) {
    clearInterval(reconnectingInterval);
    reconnectingInterval = null;
  }
};

export const playCallConnectSound = () => {
  if (localStorage.getItem('sounds_enabled') === 'false') return;
  stopRinging();
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    // Crisp, pleasant ascending dual-chime on connect (E5 -> A5)
    playSoftBellNote(ctx, 659.25, 0, 0.22, 0.22);
    playSoftBellNote(ctx, 880, 0.09, 0.34, 0.24);
  } catch (e) {}
};

export const playCallDisconnectSound = () => {
  stopRinging();
  stopReconnectingSound();
  if (localStorage.getItem('sounds_enabled') === 'false') return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    // Soft descending end-call chime (G4 -> D4)
    playTone(ctx, 392, 0, 0.16, 0.22, 'sine', 349.23);
    playTone(ctx, 293.66, 0.12, 0.28, 0.2, 'sine', 246.94);
  } catch (e) {}
};


import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, LoaderCircle, Mic, User } from 'lucide-react';
import { useAuthFile, AuthImage } from './AuthMedia';
import { FilePriority } from '../utils/fileLoader';
import { pauseAllAudio, setCurrentlyPlaying } from '../utils/audio';
import { triggerHaptic } from '../utils/haptics';

interface WhatsAppVoiceNoteProps {
  mediaUrl?: string;
  fileName?: string;
  duration?: number;
  isMe?: boolean;
  isLightBg?: boolean;
  avatarUrl?: string;
  senderInitials?: string;
  scope?: string;
  playedKey?: string;
}

const PLAYED_STORAGE_KEY = 'wa_played_voice_notes';
const BAR_COUNT = 26;

const readPlayedSet = (): Set<string> => {
  try {
    const raw = localStorage.getItem(PLAYED_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
};

const markVoiceNotePlayed = (key: string) => {
  if (!key) return;
  try {
    const set = readPlayedSet();
    if (set.has(key)) return;
    set.add(key);
    const trimmed = Array.from(set).slice(-300);
    localStorage.setItem(PLAYED_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {}
};

const formatVoiceTime = (secs: number): string => {
  if (!Number.isFinite(secs) || secs < 0) return '0:00';
  const total = Math.floor(secs);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

const buildDeterministicPeaks = (seed: string, count = BAR_COUNT): number[] => {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const peaks: number[] = [];
  for (let i = 0; i < count; i++) {
    const phrase = Math.sin((i / count) * Math.PI * 3.1 + (h & 7));
    const detail = Math.abs(Math.cos(i * 1.47 + ((h >> (i % 8)) & 15)));
    // Match recording timeline: quiet gaps appear as small crisp dots, speech bursts as taller vertical rounded bars
    const raw = Math.max(0, phrase * 0.6 + 0.28) * detail;
    peaks.push(raw < 0.2 ? 0.1 : Math.min(0.96, 0.18 + raw * 0.85));
  }
  return peaks;
};

const SPEEDS: (1 | 1.5 | 2)[] = [1, 1.5, 2];

export function WhatsAppVoiceNote({
  mediaUrl,
  fileName,
  duration: initialDurationHint,
  isMe = false,
  isLightBg = true,
  avatarUrl,
  senderInitials,
  scope,
  playedKey,
}: WhatsAppVoiceNoteProps) {
  const effectiveKey = playedKey || mediaUrl || fileName || '';
  const isMockPlaceholder = !mediaUrl || mediaUrl.includes('GkXfo69Chu1');
  const isDirectUrl =
    Boolean(mediaUrl) &&
    (mediaUrl!.startsWith('data:') || mediaUrl!.startsWith('blob:'));

  const [isPlaying, setIsPlaying] = useState(false);
  const [playRequested, setPlayRequested] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(initialDurationHint || 0);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const [hasPlayed, setHasPlayed] = useState(() =>
    effectiveKey ? readPlayedSet().has(effectiveKey) : false
  );
  const [decodedPeaks, setDecodedPeaks] = useState<number[] | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);
  const playbackRateRef = useRef<1 | 1.5 | 2>(1);
  const isScrubbingRef = useRef(false);
  playbackRateRef.current = playbackRate;
  isScrubbingRef.current = isScrubbing;

  const authResult = useAuthFile(
    isMockPlaceholder || isDirectUrl ? undefined : mediaUrl,
    {
      priority: playRequested ? FilePriority.CRITICAL : FilePriority.CHAT_AUDIO_VIDEO,
      scope,
      fileName,
      enabled: !isMockPlaceholder && !isDirectUrl,
    }
  );

  const resolvedUrl = isDirectUrl ? mediaUrl : authResult.url;
  const isMediaLoading = isDirectUrl ? false : authResult.loading;
  const downloadProgress = isDirectUrl ? 100 : authResult.progress;
  const mediaError = isDirectUrl ? null : authResult.error;

  const fallbackPeaks = useMemo(
    () => buildDeterministicPeaks(effectiveKey || 'wa_voice_note', BAR_COUNT),
    [effectiveKey]
  );
  const peaks = decodedPeaks || fallbackPeaks;

  // Decode actual voice amplitude into discrete bar/dot levels matching the recording timeline
  useEffect(() => {
    if (!resolvedUrl || isMockPlaceholder) return;
    let cancelled = false;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;

    const extract = async () => {
      try {
        const res = await fetch(resolvedUrl);
        const buf = await res.arrayBuffer();
        if (buf.byteLength > 8 * 1024 * 1024 || cancelled) return;
        const ctx = new AudioCtx();
        try {
          const audioBuffer = await ctx.decodeAudioData(buf.slice(0));
          if (cancelled) return;
          if (Number.isFinite(audioBuffer.duration) && audioBuffer.duration > 0) {
            setTotalDuration(audioBuffer.duration);
          }
          const data = audioBuffer.getChannelData(0);
          const blockSize = Math.max(1, Math.floor(data.length / BAR_COUNT));
          const rawPeaks: number[] = [];
          for (let i = 0; i < BAR_COUNT; i++) {
            const start = i * blockSize;
            const end = Math.min(data.length, start + blockSize);
            let sumSq = 0;
            for (let j = start; j < end; j++) {
              sumSq += data[j] * data[j];
            }
            rawPeaks.push(Math.sqrt(sumSq / Math.max(1, end - start)));
          }
          const maxPeak = Math.max(...rawPeaks, 0.001);
          const normalized = rawPeaks.map((p) => {
            const ratio = p / maxPeak;
            return ratio < 0.14 ? 0.1 : Math.min(1, Math.pow(ratio, 0.85));
          });
          if (!cancelled) setDecodedPeaks(normalized);
        } finally {
          ctx.close().catch(() => {});
        }
      } catch {
        // Retain deterministic discrete dot/bar fallback
      }
    };
    extract();
    return () => {
      cancelled = true;
    };
  }, [resolvedUrl, isMockPlaceholder]);

  // Attach HTMLAudioElement listeners
  useEffect(() => {
    if (!resolvedUrl || isMockPlaceholder) {
      audioRef.current = null;
      return;
    }

    const audio = new Audio(resolvedUrl);
    audio.preload = 'metadata';
    audio.playbackRate = playbackRateRef.current;
    audioRef.current = audio;

    const handleLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setTotalDuration(audio.duration);
      }
    };

    const handleTimeUpdate = () => {
      if (!isScrubbingRef.current) {
        setCurrentTime(audio.currentTime);
      }
    };

    const handleEnded = () => {
      setIsPlaying(false);
      setPlayRequested(false);
      setCurrentTime(0);
    };

    const handlePause = () => {
      setIsPlaying(false);
    };

    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('pause', handlePause);

    if (playRequested) {
      pauseAllAudio();
      setCurrentlyPlaying(audio);
      audio.playbackRate = playbackRateRef.current;
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setPlayRequested(false);
          setHasPlayed(true);
          markVoiceNotePlayed(effectiveKey);
        })
        .catch(() => {
          setIsPlaying(false);
          setPlayRequested(false);
        });
    }

    return () => {
      audio.pause();
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('pause', handlePause);
      if (fallbackTimerRef.current) {
        clearInterval(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
    };
  }, [resolvedUrl, isMockPlaceholder]);

  const togglePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('light');

    if (mediaError) {
      authResult.retry();
      setPlayRequested(true);
      return;
    }

    if (isPlaying) {
      audioRef.current?.pause();
      setIsPlaying(false);
      setPlayRequested(false);
      if (fallbackTimerRef.current) {
        clearInterval(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
      return;
    }

    if (!isMockPlaceholder && !audioRef.current) {
      setPlayRequested(true);
      return;
    }

    setHasPlayed(true);
    markVoiceNotePlayed(effectiveKey);

    if (audioRef.current) {
      pauseAllAudio();
      setCurrentlyPlaying(audioRef.current);
      audioRef.current.playbackRate = playbackRate;
      audioRef.current
        .play()
        .then(() => {
          setIsPlaying(true);
        })
        .catch(() => {
          setIsPlaying(false);
        });
    } else {
      const dur = totalDuration || 5;
      setTotalDuration(dur);
      setIsPlaying(true);
      const start = Date.now() - (currentTime / playbackRate) * 1000;
      if (fallbackTimerRef.current) clearInterval(fallbackTimerRef.current);
      fallbackTimerRef.current = window.setInterval(() => {
        const elapsed = ((Date.now() - start) / 1000) * playbackRateRef.current;
        if (elapsed >= dur) {
          setIsPlaying(false);
          setCurrentTime(0);
          if (fallbackTimerRef.current) clearInterval(fallbackTimerRef.current);
        } else {
          setCurrentTime(elapsed);
        }
      }, 60);
    }
  };

  const handleCycleSpeed = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('light');
    const idx = SPEEDS.indexOf(playbackRate);
    const next = SPEEDS[(idx + 1) % SPEEDS.length];
    setPlaybackRate(next);
    playbackRateRef.current = next;
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  };

  const seekToClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const dur =
      (audioRef.current && Number.isFinite(audioRef.current.duration) && audioRef.current.duration) ||
      totalDuration ||
      0;
    if (dur <= 0) return;
    const nextTime = pct * dur;
    setCurrentTime(nextTime);
    if (audioRef.current) {
      audioRef.current.currentTime = nextTime;
    }
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setIsScrubbing(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    seekToClientX(e.clientX);
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    e.stopPropagation();
    seekToClientX(e.clientX);
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    e.stopPropagation();
    seekToClientX(e.clientX);
    setIsScrubbing(false);
  };

  const progressRatio = totalDuration > 0 ? Math.max(0, Math.min(1, currentTime / totalDuration)) : 0;
  const progressPct = progressRatio * 100;

  // Show speed button ONLY when actively playing or paused mid-playback (>0s), otherwise show avatar+mic
  const showSpeedControl = isPlaying || currentTime > 0.05;

  const playedColor = isMe
    ? isLightBg
      ? '#00A884'
      : '#FFFFFF'
    : hasPlayed
    ? '#53BDEB'
    : '#00A884';
  const unplayedColor = isLightBg ? 'rgba(17, 27, 33, 0.28)' : 'rgba(233, 237, 239, 0.34)';
  const iconColor = isLightBg ? '#54656F' : '#CBD5E1';
  const textColor = isLightBg ? '#667781' : 'rgba(233, 237, 239, 0.72)';
  const speedBg = isLightBg ? 'rgba(17, 27, 33, 0.14)' : 'rgba(0, 0, 0, 0.28)';
  const speedText = isLightBg ? '#111B21' : '#FFFFFF';
  const micBadgeColor = hasPlayed ? '#53BDEB' : '#00A884';

  const displayTime =
    mediaError
      ? 'Retry'
      : isMediaLoading && !resolvedUrl
      ? `${downloadProgress || 0}%`
      : showSpeedControl
      ? formatVoiceTime(currentTime)
      : formatVoiceTime(totalDuration || initialDurationHint || 0);

  return (
    <div
      className="flex items-center gap-2 w-[224px] sm:w-[252px] max-w-full overflow-hidden py-1 select-none"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Left slot: Profile picture (with mic badge) by default; swaps to Speed button (1×/1.5×/2×) when played */}
      <div className="relative w-11 h-11 shrink-0 flex items-center justify-center">
        {showSpeedControl ? (
          <button
            type="button"
            onClick={handleCycleSpeed}
            style={{ backgroundColor: speedBg, color: speedText }}
            className="w-12 h-8 rounded-full flex items-center justify-center text-[13px] font-bold leading-none tabular-nums cursor-pointer active:scale-95 transition-all"
            title="Change playback speed"
            aria-label={`Playback speed ${playbackRate}x`}
          >
            {playbackRate}×
          </button>
        ) : (
          <div className="relative w-11 h-11">
            <div className="w-11 h-11 rounded-full overflow-hidden bg-black/10 dark:bg-white/10 flex items-center justify-center border border-black/5">
              {avatarUrl ? (
                <AuthImage
                  src={avatarUrl}
                  priority={FilePriority.CHAT_IMAGE}
                  alt="Voice sender"
                  className="w-full h-full object-cover"
                  fallback={
                    senderInitials ? (
                      <span className="text-xs font-bold" style={{ color: iconColor }}>
                        {senderInitials}
                      </span>
                    ) : (
                      <User size={18} style={{ color: iconColor }} />
                    )
                  }
                />
              ) : senderInitials ? (
                <span className="text-xs font-bold" style={{ color: iconColor }}>
                  {senderInitials}
                </span>
              ) : (
                <User size={18} style={{ color: iconColor }} />
              )}
            </div>
            <span
              className="absolute -bottom-0.5 -right-0.5 w-[18px] h-[18px] rounded-full flex items-center justify-center ring-2 ring-white/90"
              style={{
                backgroundColor: isLightBg ? '#FFFFFF' : '#202C33',
                color: micBadgeColor,
                boxShadow: '0 1px 2px rgba(0,0,0,0.2)',
              }}
              title={hasPlayed ? 'Played' : 'Unplayed voice note'}
            >
              <Mic size={10} strokeWidth={2.2} fill="none" />
            </span>
          </div>
        )}
      </div>

      {/* Play / Pause Button */}
      <button
        type="button"
        onClick={togglePlay}
        className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 active:scale-90 transition-transform cursor-pointer hover:bg-black/5 dark:hover:bg-white/10"
        style={{ color: iconColor }}
        aria-label={isPlaying ? 'Pause voice note' : 'Play voice note'}
        title={
          mediaError
            ? 'Tap to retry'
            : isMediaLoading && !resolvedUrl
            ? `Loading ${downloadProgress}%`
            : isPlaying
            ? 'Pause'
            : 'Play'
        }
      >
        {(isMediaLoading && !resolvedUrl) || playRequested ? (
          <LoaderCircle size={20} className="animate-spin" style={{ color: playedColor }} />
        ) : isPlaying ? (
          <Pause size={22} fill="currentColor" strokeWidth={0} />
        ) : (
          <Play size={22} fill="currentColor" strokeWidth={0} className="ml-0.5" />
        )}
      </button>

      {/* Right: Discrete Vertical Bars & Dots Timeline (matching the recording timeline) + Aligned Scrubber Dot */}
      <div className="flex-1 min-w-0 flex flex-col gap-0.5 pt-1.5 overflow-hidden">
        <div
          ref={trackRef}
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={handleTrackPointerUp}
          onPointerCancel={handleTrackPointerUp}
          className="relative w-full h-[28px] flex items-center justify-between gap-[2px] cursor-pointer touch-none overflow-hidden px-[1px]"
          role="slider"
          aria-label="Voice note progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(totalDuration || initialDurationHint || 0)}
          aria-valuenow={Math.round(currentTime)}
        >
          {peaks.map((lvl, idx) => {
            const barRatio = peaks.length > 1 ? idx / (peaks.length - 1) : 0;
            const isActive = progressPct > 0 && barRatio <= progressRatio;
            const barHeight = Math.max(3, Math.round(lvl * 22));
            return (
              <span
                key={idx}
                className="flex-1 min-w-0 max-w-[3px] rounded-full transition-colors duration-75"
                style={{
                  height: `${barHeight}px`,
                  backgroundColor: isActive ? playedColor : unplayedColor,
                }}
              />
            );
          })}

          {/* Scrubber dot strictly clamped & aligned inside the track bounds */}
          <div
            className="absolute top-1/2 w-2.5 h-2.5 rounded-full pointer-events-none shadow-sm"
            style={{
              left: `clamp(5px, ${progressPct}%, calc(100% - 5px))`,
              backgroundColor: isMe && !isLightBg ? '#FFFFFF' : playedColor,
              transform: `translate(-50%, -50%) scale(${isScrubbing ? 1.25 : 1})`,
              transition: isScrubbing ? 'none' : 'transform 75ms ease',
            }}
          />
        </div>

        {/* Duration / elapsed timestamp underneath */}
        <div className="flex items-center justify-between">
          <span
            className="text-[11px] font-medium tabular-nums leading-none"
            style={{ color: textColor }}
          >
            {displayTime}
          </span>
        </div>
      </div>
    </div>
  );
}

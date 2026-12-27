import React, { useEffect, useRef, useState } from 'react';
import { Trash2, Pause, Mic, Lock, ChevronLeft, ChevronUp, Play } from 'lucide-react';
import { motion } from 'motion/react';

/**
 * Iconic WhatsApp solid send arrow icon (matches the sleek chevron-plane send button).
 */
export function WhatsAppSendIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
    </svg>
  );
}

const formatDuration = (secs: number): string => {
  const safe = Math.max(0, Math.floor(secs));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

const MAX_TIMELINE_BARS = 40;

interface DiscreteAmplitudeTimelineProps {
  levels: number[];
  isPaused: boolean;
  progressRatio?: number;
  onSeekRatio?: (ratio: number) => void;
}

function DiscreteAmplitudeTimeline({
  levels,
  isPaused,
  progressRatio = 0,
  onSeekRatio,
}: DiscreteAmplitudeTimelineProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const clampedRatio = Math.max(0, Math.min(1, progressRatio));
  const progressPct = clampedRatio * 100;

  const seekFromClientX = (clientX: number) => {
    if (!trackRef.current || !onSeekRatio) return;
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onSeekRatio(ratio);
  };

  return (
    <div
      ref={trackRef}
      onPointerDown={(e) => {
        if (!isPaused || !onSeekRatio) return;
        e.stopPropagation();
        setIsScrubbing(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        seekFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (!isScrubbing) return;
        e.stopPropagation();
        seekFromClientX(e.clientX);
      }}
      onPointerUp={(e) => {
        if (!isScrubbing) return;
        e.stopPropagation();
        seekFromClientX(e.clientX);
        setIsScrubbing(false);
      }}
      onPointerCancel={() => setIsScrubbing(false)}
      className={`relative flex-1 min-w-0 h-8 flex items-center justify-between gap-[2.5px] ${
        isPaused && onSeekRatio ? 'cursor-pointer touch-none' : 'overflow-hidden'
      }`}
    >
      {levels.map((lvl, idx) => {
        const barRatio = levels.length > 1 ? idx / (levels.length - 1) : 0;
        const isPlayed = isPaused && progressPct > 0 && barRatio <= clampedRatio;
        // Discrete vertical bars & dots: silence renders as a small 3px dot, voice peaks as crisp vertical pills
        const barHeight = Math.max(3, Math.round(lvl * 28));
        return (
          <span
            key={idx}
            className="flex-1 max-w-[3.5px] min-w-[2.5px] rounded-full transition-[height,background-color] duration-75"
            style={{
              height: `${barHeight}px`,
              backgroundColor: isPlayed
                ? '#00A884'
                : 'currentColor',
              opacity: isPlayed ? 1 : 0.42,
            }}
          />
        );
      })}

      {/* Scrubber dot shown when paused, exactly centered on midline and progress ratio */}
      {isPaused && (
        <div
          className="absolute top-1/2 w-3.5 h-3.5 rounded-full bg-rose-500 shadow-sm pointer-events-none"
          style={{
            left: `${progressPct}%`,
            transform: `translate(-50%, -50%) scale(${isScrubbing ? 1.2 : 1})`,
            transition: isScrubbing ? 'none' : 'transform 75ms ease',
          }}
        />
      )}
    </div>
  );
}

interface WhatsAppLockedRecordingPanelProps {
  stream: MediaStream | null;
  recordingState: 'idle' | 'recording' | 'paused';
  duration: number;
  isPreviewPlaying?: boolean;
  previewCurrentTime?: number;
  onTogglePreviewPlay?: () => void;
  onSeekPreview?: (timeSecs: number) => void;
  onDelete: () => void;
  onPause: () => void;
  onResume: () => void;
  onSend: () => void;
}

export function WhatsAppLockedRecordingPanel({
  stream,
  recordingState,
  duration,
  isPreviewPlaying = false,
  previewCurrentTime = 0,
  onTogglePreviewPlay,
  onSeekPreview,
  onDelete,
  onPause,
  onResume,
  onSend,
}: WhatsAppLockedRecordingPanelProps) {
  const isPaused = recordingState === 'paused';
  const [levels, setLevels] = useState<number[]>(() => Array(MAX_TIMELINE_BARS).fill(0.08));
  const rafRef = useRef<number | null>(null);
  const lastSampleAtRef = useRef<number>(0);

  // Sample live mic amplitude into discrete vertical bars/dots; preserve levels when paused!
  useEffect(() => {
    if (recordingState !== 'recording') {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    let audioCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let dataArray: Uint8Array | null = null;

    if (stream) {
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        audioCtx = new AudioCtx();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.55;
        const source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);
        dataArray = new Uint8Array(analyser.frequencyBinCount);
      } catch {
        audioCtx = null;
        analyser = null;
      }
    }

    const tick = (now: number) => {
      if (now - lastSampleAtRef.current >= 90) {
        lastSampleAtRef.current = now;
        let nextAmp = 0.08;
        if (analyser && dataArray) {
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          const avg = sum / Math.max(1, dataArray.length);
          // Map quiet background to crisp small dots and speech to tall rounded bars
          const scaled = Math.max(0, (avg - 8) / 110);
          nextAmp = Math.max(0.08, Math.min(1, scaled));
        } else {
          nextAmp = 0.08 + Math.abs(Math.sin(now * 0.009)) * 0.55;
        }
        setLevels((prev) => {
          const updated =
            prev.length >= MAX_TIMELINE_BARS
              ? prev.slice(prev.length - MAX_TIMELINE_BARS + 1)
              : [...prev];
          updated.push(nextAmp);
          return updated;
        });
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (audioCtx) {
        audioCtx.close().catch(() => {});
      }
    };
  }, [stream, recordingState]);

  const progressRatio = duration > 0 ? Math.max(0, Math.min(1, previewCurrentTime / duration)) : 0;

  return (
    <motion.div
      initial={{ y: 24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 24, opacity: 0 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      className="w-full rounded-t-[28px] bg-[#FFFFFF] dark:bg-[#161B1F] border-t border-black/10 dark:border-white/10 shadow-[0_-4px_20px_rgba(0,0,0,0.16)] px-4 pt-4 pb-4 flex flex-col gap-4"
    >
      {/* Top Row:
          - Recording: [Duration] on left (NO pulsing dot) + [Live discrete vertical bars/dots timeline]
          - Paused: [Play/Pause preview] on left + [Timeline with scrubber dot] + [Duration] on right */}
      <div className="flex items-center gap-3 min-w-0 text-[#54656F] dark:text-[#CBD5E1]">
        {isPaused ? (
          <>
            <button
              type="button"
              onClick={onTogglePreviewPlay}
              className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-[#111B21] dark:text-white hover:bg-black/5 dark:hover:bg-white/10 active:scale-90 transition-all cursor-pointer"
              title={isPreviewPlaying ? 'Pause preview' : 'Play preview'}
              aria-label={isPreviewPlaying ? 'Pause preview' : 'Play preview'}
            >
              {isPreviewPlaying ? (
                <Pause size={24} fill="currentColor" strokeWidth={0} />
              ) : (
                <Play size={24} fill="currentColor" strokeWidth={0} className="ml-0.5" />
              )}
            </button>

            <DiscreteAmplitudeTimeline
              levels={levels}
              isPaused={true}
              progressRatio={progressRatio}
              onSeekRatio={(ratio) => onSeekPreview?.(ratio * duration)}
            />

            <span className="text-[19px] font-bold font-mono text-[#111B21] dark:text-white tabular-nums shrink-0 min-w-[46px] text-right">
              {formatDuration(isPreviewPlaying ? previewCurrentTime : duration)}
            </span>
          </>
        ) : (
          <>
            <span className="text-[19px] font-bold font-mono text-[#111B21] dark:text-white tabular-nums shrink-0 min-w-[46px]">
              {formatDuration(duration)}
            </span>

            <DiscreteAmplitudeTimeline levels={levels} isPaused={false} />
          </>
        )}
      </div>

      {/* Bottom Row: Circular Danger Delete (left), Rounded-Rectangle Bold Resume/Pause (center), Circular Send (right) */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onDelete}
          className="w-12 h-12 rounded-full shrink-0 flex items-center justify-center bg-rose-500/15 hover:bg-rose-500/25 dark:bg-rose-500/20 dark:hover:bg-rose-500/30 text-rose-600 dark:text-rose-400 active:scale-95 transition-all cursor-pointer"
          title="Delete recording"
          aria-label="Delete recording"
        >
          <Trash2 size={24} strokeWidth={2.3} />
        </button>

        {isPaused ? (
          <button
            type="button"
            onClick={onResume}
            className="flex-1 h-12 rounded-2xl flex items-center justify-center gap-2.5 bg-rose-500/15 hover:bg-rose-500/25 dark:bg-[#4A1C26] dark:hover:bg-[#5B2330] text-rose-700 dark:text-white text-[16px] font-bold tracking-tight active:scale-[0.98] transition-all cursor-pointer"
            title="Resume"
            aria-label="Resume"
          >
            <Mic size={22} strokeWidth={2.3} />
            <span>Resume</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onPause}
            className="flex-1 h-12 rounded-2xl flex items-center justify-center gap-2.5 bg-slate-200/85 hover:bg-slate-300/80 dark:bg-[#272D32] dark:hover:bg-[#323A40] text-slate-900 dark:text-white text-[16px] font-bold tracking-tight active:scale-[0.98] transition-all cursor-pointer"
            title="Pause"
            aria-label="Pause"
          >
            <Pause size={21} strokeWidth={2.4} />
            <span>Pause</span>
          </button>
        )}

        <button
          type="button"
          onClick={onSend}
          className="w-12 h-12 rounded-full shrink-0 bg-[#00A884] hover:bg-[#019676] text-white flex items-center justify-center shadow-md active:scale-95 transition-all cursor-pointer"
          title="Send voice note"
          aria-label="Send voice note"
        >
          <WhatsAppSendIcon className="w-[22px] h-[22px] ml-0.5" />
        </button>
      </div>
    </motion.div>
  );
}

interface WhatsAppSlideLockIndicatorProps {
  dragOffsetX: number;
  dragOffsetY: number;
  duration: number;
}

export function WhatsAppSlideCancelBar({
  dragOffsetX,
  duration,
}: {
  dragOffsetX: number;
  duration: number;
}) {
  const slideProgress = Math.max(0, Math.min(1, -dragOffsetX / 105));
  return (
    <div className="flex-1 flex items-center justify-between gap-2 px-2.5 py-2.5 overflow-hidden select-none">
      <div className="flex items-center gap-2.5 shrink-0">
        <Mic size={20} strokeWidth={2.3} className="text-rose-500 animate-pulse shrink-0" />
        <span className="text-[17px] font-semibold font-mono text-[#111B21] dark:text-[#E9EDEF] tabular-nums">
          {formatDuration(duration)}
        </span>
      </div>

      <motion.div
        style={{
          transform: `translateX(${Math.max(-68, dragOffsetX * 0.6)}px)`,
          opacity: Math.max(0.15, 1 - slideProgress * 0.85),
        }}
        className="flex items-center gap-1 text-[#667781] dark:text-[#8696A0] text-[14px] font-medium whitespace-nowrap"
      >
        <ChevronLeft size={16} className="animate-pulse" />
        <span>{slideProgress > 0.78 ? 'Release to cancel' : 'Slide to cancel'}</span>
      </motion.div>
    </div>
  );
}

export function WhatsAppLockPill({ dragOffsetY }: WhatsAppSlideLockIndicatorProps) {
  const lockProgress = Math.max(0, Math.min(1, -dragOffsetY / 68));
  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.9 }}
      animate={{
        opacity: 1,
        y: Math.max(-24, dragOffsetY * 0.35),
        scale: 1 + lockProgress * 0.08,
      }}
      exit={{ opacity: 0, y: 10, scale: 0.85 }}
      className={`absolute bottom-[58px] right-0 z-40 w-[46px] pt-3 pb-4 rounded-full flex flex-col items-center justify-center gap-2 shadow-lg border pointer-events-none transition-colors ${
        lockProgress > 0.85
          ? 'bg-[#00A884] text-white border-[#00A884]'
          : 'bg-[#FFFFFF] dark:bg-[#1E2429] text-[#54656F] dark:text-white border-black/10 dark:border-white/10'
      }`}
    >
      <Lock size={19} strokeWidth={2.4} fill="currentColor" />
      <motion.div
        animate={{ y: [0, -3, 0] }}
        transition={{ repeat: Infinity, duration: 0.9, ease: 'easeInOut' }}
      >
        <ChevronUp size={16} strokeWidth={2.6} />
      </motion.div>
    </motion.div>
  );
}

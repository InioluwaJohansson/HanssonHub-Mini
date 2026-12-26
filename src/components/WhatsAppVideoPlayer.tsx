import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Play, Pause, LoaderCircle, AlertCircle, RefreshCw, FastForward } from 'lucide-react';
import { useAuthFile } from './AuthMedia';
import { FilePriority } from '../utils/fileLoader';

interface WhatsAppVideoPlayerProps {
  src?: string | null;
  fileName?: string;
  contentType?: string;
  scope?: string;
  priority?: number;
  autoPlay?: boolean;
  className?: string;
  onResolvedUrl?: (url: string) => void;
}

const isDirectUrl = (val?: string | null) => {
  if (!val) return false;
  const trimmed = val.trim();
  return trimmed.startsWith('data:') || trimmed.startsWith('blob:');
};

const formatVideoTime = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

export function WhatsAppVideoPlayer({
  src,
  fileName,
  contentType,
  scope,
  priority = FilePriority.CRITICAL,
  autoPlay = false,
  className = '',
  onResolvedUrl,
}: WhatsAppVideoPlayerProps) {
  const direct = isDirectUrl(src);
  const authResult = useAuthFile(direct ? null : src, {
    priority,
    scope,
    fileName,
    contentType,
    enabled: !direct && Boolean(src),
  });

  const resolvedUrl = direct ? (src || undefined) : authResult.url;
  const loading = direct ? false : authResult.loading;
  const progress = direct ? 100 : authResult.progress;
  const error = direct ? null : authResult.error;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const didTriggerHoldRef = useRef(false);
  const hideControlsTimerRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isSpeed2x, setIsSpeed2x] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [showControls, setShowControls] = useState(true);
  const [isScrubbing, setIsScrubbing] = useState(false);

  useEffect(() => {
    if (resolvedUrl && onResolvedUrl) {
      onResolvedUrl(resolvedUrl);
    }
  }, [resolvedUrl, onResolvedUrl]);

  const scheduleHideControls = useCallback(() => {
    if (hideControlsTimerRef.current !== null) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
    if (isPlaying && !isScrubbing && !isSpeed2x) {
      hideControlsTimerRef.current = window.setTimeout(() => {
        setShowControls(false);
      }, 2800);
    }
  }, [isPlaying, isScrubbing, isSpeed2x]);

  useEffect(() => {
    scheduleHideControls();
    return () => {
      if (hideControlsTimerRef.current !== null) {
        window.clearTimeout(hideControlsTimerRef.current);
      }
    };
  }, [scheduleHideControls]);

  const enforceFullVolume = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = false;
    el.volume = 1.0;
  }, []);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !resolvedUrl) return;
    enforceFullVolume();
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
    setShowControls(true);

    if (autoPlay) {
      el.play().catch(() => {
        // Keep center play button visible if browser blocks unmuted autoplay
        setIsPlaying(false);
        setShowControls(true);
      });
    }
  }, [resolvedUrl, autoPlay, enforceFullVolume]);

  const setPlayback2x = useCallback((active: boolean) => {
    const el = videoRef.current;
    if (el) {
      el.playbackRate = active ? 2.0 : 1.0;
    }
    setIsSpeed2x(active);
    if (active) {
      setShowControls(true);
      if (el && el.paused) {
        enforceFullVolume();
        el.play().catch(() => {});
      }
    }
  }, [enforceFullVolume]);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const stopSpeedHold = useCallback(() => {
    clearHoldTimer();
    if (isSpeed2x) {
      setPlayback2x(false);
    }
  }, [clearHoldTimer, isSpeed2x, setPlayback2x]);

  useEffect(() => {
    const onBlur = () => stopSpeedHold();
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      clearHoldTimer();
    };
  }, [stopSpeedHold, clearHoldTimer]);

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    enforceFullVolume();
    if (el.paused || el.ended) {
      if (el.ended) el.currentTime = 0;
      el.play().catch(() => {});
    } else {
      el.pause();
    }
    setShowControls(true);
  }, [enforceFullVolume]);

  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    didTriggerHoldRef.current = false;
    clearHoldTimer();
    holdTimerRef.current = window.setTimeout(() => {
      didTriggerHoldRef.current = true;
      setPlayback2x(true);
    }, 200);
  };

  const handleSurfacePointerUp = () => {
    const wasHold = didTriggerHoldRef.current;
    clearHoldTimer();
    if (wasHold) {
      didTriggerHoldRef.current = false;
      setPlayback2x(false);
      return;
    }
    if (!showControls) {
      setShowControls(true);
      scheduleHideControls();
    } else {
      togglePlay();
    }
  };

  const handleSurfacePointerCancel = () => {
    clearHoldTimer();
    if (didTriggerHoldRef.current || isSpeed2x) {
      didTriggerHoldRef.current = false;
      setPlayback2x(false);
    }
  };

  const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = parseFloat(e.target.value);
    setCurrentTime(next);
    if (videoRef.current && Number.isFinite(next)) {
      videoRef.current.currentTime = next;
    }
  };

  if (!src) return null;

  if (loading && !resolvedUrl) {
    return (
      <div className={`w-full h-full flex flex-col items-center justify-center gap-3 text-zinc-700 dark:text-zinc-200 ${className}`}>
        <LoaderCircle size={32} className="animate-spin text-[#00A884]" />
        <span className="text-xs font-medium tabular-nums">
          {progress > 0 ? `Loading ${progress}%` : 'Loading video...'}
        </span>
      </div>
    );
  }

  if (error || !resolvedUrl) {
    return (
      <div className={`w-full h-full flex flex-col items-center justify-center gap-3 text-zinc-700 dark:text-zinc-200 ${className}`}>
        <AlertCircle size={28} className="text-rose-500" />
        <span className="text-sm font-medium">Video unavailable</span>
        {!direct && (
          <button
            type="button"
            onClick={authResult.retry}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw size={14} /> Retry
          </button>
        )}
      </div>
    );
  }

  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <div
      className={`relative w-full h-full flex items-center justify-center overflow-hidden select-none touch-none ${className}`}
      onPointerDown={handleSurfacePointerDown}
      onPointerUp={handleSurfacePointerUp}
      onPointerLeave={handleSurfacePointerCancel}
      onPointerCancel={handleSurfacePointerCancel}
      onContextMenu={(e) => e.preventDefault()}
    >
      <video
        ref={videoRef}
        src={resolvedUrl}
        playsInline
        preload="auto"
        controls={false}
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          enforceFullVolume();
          if (Number.isFinite(el.duration)) setDuration(el.duration);
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d)) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          if (!isScrubbing) setCurrentTime(e.currentTarget.currentTime);
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => {
          setIsPlaying(false);
          setShowControls(true);
        }}
        onEnded={() => {
          setIsPlaying(false);
          setIsSpeed2x(false);
          setShowControls(true);
        }}
        className="w-full h-full object-contain pointer-events-none"
      />

      {/* 2x Speed Indicator while holding */}
      {isSpeed2x && (
        <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/70 backdrop-blur-md text-white text-xs font-semibold tabular-nums shadow-lg">
          <FastForward size={14} className="fill-white" />
          <span>2×</span>
        </div>
      )}

      {/* Center WhatsApp-style Play/Pause Button */}
      {(!isPlaying || (showControls && !isSpeed2x)) && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            togglePlay();
          }}
          aria-label={isPlaying ? 'Pause video' : 'Play video'}
          className={`absolute z-10 w-16 h-16 rounded-full bg-black/55 hover:bg-black/70 active:scale-95 backdrop-blur-sm border border-white/25 text-white flex items-center justify-center shadow-2xl transition-all duration-150 cursor-pointer ${
            isPlaying ? 'opacity-90' : 'opacity-100'
          }`}
        >
          {isPlaying ? (
            <Pause size={28} className="fill-white" />
          ) : (
            <Play size={28} className="fill-white ml-1" />
          )}
        </button>
      )}

      {/* Custom Bottom Controls — no fullscreen button, no sound button (default 100%) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className={`absolute bottom-0 left-0 right-0 z-20 px-4 pt-6 pb-3 bg-gradient-to-t from-black/75 via-black/40 to-transparent transition-opacity duration-200 ${
          showControls || !isPlaying ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-3 w-full max-w-2xl mx-auto">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="min-w-[40px] min-h-[40px] rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            {isPlaying ? <Pause size={18} className="fill-white" /> : <Play size={18} className="fill-white ml-0.5" />}
          </button>

          <span className="text-[11px] font-medium text-white/95 tabular-nums shrink-0 min-w-[34px]">
            {formatVideoTime(currentTime)}
          </span>

          <div className="relative flex-1 flex items-center h-8">
            <div className="w-full h-1 rounded-full bg-white/30 overflow-hidden">
              <div
                className="h-full bg-[#00A884] transition-[width] duration-75"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.05}
              value={Math.min(currentTime, duration || 0)}
              onPointerDown={() => setIsScrubbing(true)}
              onPointerUp={() => setIsScrubbing(false)}
              onChange={handleSeekChange}
              aria-label="Seek video"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </div>

          <span className="text-[11px] font-medium text-white/80 tabular-nums shrink-0 min-w-[34px] text-right">
            {formatVideoTime(duration)}
          </span>

          {/* Dedicated Hold-for-2x Speed Button */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              setPlayback2x(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setPlayback2x(false);
            }}
            onPointerLeave={() => {
              if (isSpeed2x) setPlayback2x(false);
            }}
            onPointerCancel={() => {
              if (isSpeed2x) setPlayback2x(false);
            }}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="Hold to play at 2x speed"
            title="Hold for 2× speed"
            className={`min-h-[40px] px-3 rounded-full text-xs font-semibold tabular-nums flex items-center gap-1 shrink-0 transition-all select-none cursor-pointer ${
              isSpeed2x
                ? 'bg-[#00A884] text-white scale-95 shadow-lg'
                : 'bg-white/15 hover:bg-white/25 text-white'
            }`}
          >
            <FastForward size={13} className="fill-current" />
            <span>2×</span>
          </button>
        </div>
      </div>
    </div>
  );
}

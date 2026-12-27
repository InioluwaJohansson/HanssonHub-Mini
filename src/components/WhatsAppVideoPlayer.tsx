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
  compact?: boolean;
  className?: string;
  allowParentSwipe?: boolean;
  isActive?: boolean;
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
  compact = false,
  className = '',
  allowParentSwipe = false,
  isActive = true,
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
  const didDragRef = useRef(false);
  const surfaceStartRef = useRef<{ x: number; y: number } | null>(null);
  const hideControlsTimerRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isSpeed2x, setIsSpeed2x] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [showControls, setShowControls] = useState(true);
  const [isScrubbing, setIsScrubbing] = useState(false);

  // Pause video cleanly when swiped away inside a carousel
  useEffect(() => {
    if (!isActive && videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
  }, [isActive]);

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
    didDragRef.current = false;
    surfaceStartRef.current = { x: e.clientX, y: e.clientY };
    clearHoldTimer();
    holdTimerRef.current = window.setTimeout(() => {
      if (didDragRef.current) return;
      didTriggerHoldRef.current = true;
      setPlayback2x(true);
    }, 240);
  };

  const handleSurfacePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = surfaceStartRef.current;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) {
      didDragRef.current = true;
      clearHoldTimer();
      if (isSpeed2x) setPlayback2x(false);
    }
  };

  const handleSurfacePointerUp = () => {
    const wasHold = didTriggerHoldRef.current;
    const wasDrag = didDragRef.current;
    surfaceStartRef.current = null;
    didDragRef.current = false;
    clearHoldTimer();
    if (wasHold) {
      didTriggerHoldRef.current = false;
      setPlayback2x(false);
      return;
    }
    if (wasDrag) return;
    if (!showControls) {
      setShowControls(true);
      scheduleHideControls();
    } else {
      togglePlay();
    }
  };

  const handleSurfacePointerCancel = () => {
    surfaceStartRef.current = null;
    didDragRef.current = false;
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
      className={`relative w-full ${compact ? 'min-h-[140px] max-h-60 bg-black/95' : 'h-full'} flex items-center justify-center overflow-hidden select-none touch-none ${className}`}
      onPointerDown={(e) => {
        if (!allowParentSwipe) e.stopPropagation();
        handleSurfacePointerDown(e);
      }}
      onPointerMove={handleSurfacePointerMove}
      onPointerUp={(e) => {
        if (!allowParentSwipe) e.stopPropagation();
        handleSurfacePointerUp();
      }}
      onPointerLeave={allowParentSwipe ? undefined : handleSurfacePointerCancel}
      onPointerCancel={handleSurfacePointerCancel}
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => { if (!allowParentSwipe) e.stopPropagation(); }}
      onTouchMove={(e) => { if (!allowParentSwipe) e.stopPropagation(); }}
      onTouchEnd={(e) => { if (!allowParentSwipe) e.stopPropagation(); }}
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
        className={`w-full ${compact ? 'max-h-60 h-auto' : 'h-full'} object-contain pointer-events-none`}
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
          className={`absolute z-10 ${compact ? 'w-12 h-12' : 'w-16 h-16'} rounded-full bg-black/55 hover:bg-black/70 active:scale-95 backdrop-blur-sm border border-white/25 text-white flex items-center justify-center shadow-2xl transition-all duration-150 cursor-pointer ${
            isPlaying ? 'opacity-90' : 'opacity-100'
          }`}
        >
          {isPlaying ? (
            <Pause size={compact ? 22 : 28} className="fill-white" />
          ) : (
            <Play size={compact ? 22 : 28} className="fill-white ml-0.5" />
          )}
        </button>
      )}

      {/* Custom Bottom Controls — no fullscreen button, no sound button (default 100%) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className={`absolute bottom-0 left-0 right-0 z-20 ${compact ? 'px-2.5 pt-5 pb-2' : 'px-4 pt-6 pb-3'} bg-gradient-to-t from-black/75 via-black/40 to-transparent transition-opacity duration-200 ${
          showControls || !isPlaying ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className={`flex items-center ${compact ? 'gap-2' : 'gap-3'} w-full max-w-2xl mx-auto`}>
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className={`${compact ? 'min-w-[32px] min-h-[32px]' : 'min-w-[40px] min-h-[40px]'} rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors`}
          >
            {isPlaying ? (
              <Pause size={compact ? 15 : 18} className="fill-white" />
            ) : (
              <Play size={compact ? 15 : 18} className="fill-white ml-0.5" />
            )}
          </button>

          <span className={`${compact ? 'text-[10px] min-w-[28px]' : 'text-[11px] min-w-[34px]'} font-medium text-white/95 tabular-nums shrink-0`}>
            {formatVideoTime(currentTime)}
          </span>

          <div className={`relative flex-1 flex items-center ${compact ? 'h-6' : 'h-8'}`}>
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

          <span className={`${compact ? 'text-[10px] min-w-[28px]' : 'text-[11px] min-w-[34px]'} font-medium text-white/80 tabular-nums shrink-0 text-right`}>
            {formatVideoTime(duration)}
          </span>
        </div>
      </div>
    </div>
  );
}

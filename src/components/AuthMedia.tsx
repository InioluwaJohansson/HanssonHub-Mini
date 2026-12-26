import React, { useState, useEffect, useRef, useCallback } from 'react';
import { LoaderCircle, RefreshCw, AlertCircle, Play, Video } from 'lucide-react';
import {
  fetchAuthenticatedFile,
  getCachedFileResult,
  getFileDataEndpointUrl,
  prioritizeAuthenticatedFile,
  subscribeFileLoaded,
  FilePriority,
} from '../utils/fileLoader';

interface UseAuthFileOptions {
  priority?: number;
  scope?: string;
  fileName?: string;
  contentType?: string;
  enabled?: boolean;
}

export function useAuthFile(pointer?: string | null, options: UseAuthFileOptions = {}) {
  const { priority = FilePriority.NORMAL, scope, fileName, contentType, enabled = true } = options;

  const initialCached = enabled && pointer ? getCachedFileResult(pointer) : null;

  const [url, setUrl] = useState<string | undefined>(initialCached?.url);
  const [resolvedType, setResolvedType] = useState<string>(initialCached?.contentType || contentType || '');
  const [loading, setLoading] = useState<boolean>(Boolean(enabled && pointer && !initialCached));
  const [progress, setProgress] = useState<number>(initialCached ? 100 : 0);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const retry = useCallback(() => {
    setError(null);
    setRetryCount((c) => c + 1);
  }, []);

  const priorityRef = useRef(priority);
  const scopeRef = useRef(scope);
  priorityRef.current = priority;
  scopeRef.current = scope;

  // Dynamically upgrade priority/scope without aborting an in-progress download
  useEffect(() => {
    if (enabled && pointer && pointer.trim()) {
      prioritizeAuthenticatedFile(pointer, priority, scope);
    }
  }, [pointer, priority, scope, enabled]);

  useEffect(() => {
    if (!enabled || !pointer || !pointer.trim()) {
      setUrl(undefined);
      setLoading(false);
      setError(null);
      setProgress(0);
      return;
    }

    const cached = getCachedFileResult(pointer);
    if (cached) {
      setUrl(cached.url);
      setResolvedType(cached.contentType || contentType || '');
      setLoading(false);
      setError(null);
      setProgress(100);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setProgress(0);

    fetchAuthenticatedFile(pointer, {
      priority: priorityRef.current,
      scope: scopeRef.current,
      fileName,
      contentType,
      signal: controller.signal,
      onProgress: (pct) => {
        if (!controller.signal.aborted) {
          setProgress(pct);
        }
      },
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setUrl(res.url);
          setResolvedType(res.contentType || contentType || '');
          setLoading(false);
          setProgress(100);
        }
      })
      .catch((err: any) => {
        if (!controller.signal.aborted && err?.name !== 'AbortError') {
          setError(err?.message || 'Failed to load file');
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [pointer, fileName, contentType, enabled, retryCount]);

  // Immediately update when the same file finishes loading elsewhere (e.g. video message -> reference preview)
  useEffect(() => {
    if (!enabled || !pointer || !pointer.trim()) return;
    const expectedKey = getFileDataEndpointUrl(pointer);
    if (!expectedKey) return;

    return subscribeFileLoaded((key, res) => {
      if (key === expectedKey) {
        setUrl(res.url);
        setResolvedType(res.contentType || contentType || '');
        setLoading(false);
        setError(null);
        setProgress(100);
      }
    });
  }, [pointer, contentType, enabled]);

  return { url, contentType: resolvedType, loading, progress, error, retry };
}

interface AuthImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
  priority?: number;
  scope?: string;
  fileName?: string;
  fallback?: React.ReactNode;
}

export function AuthImage({
  src,
  priority = FilePriority.LOW,
  scope,
  fileName,
  fallback,
  className = '',
  alt = '',
  ...rest
}: AuthImageProps) {
  const { url, loading, error } = useAuthFile(src, { priority, scope, fileName });

  if (!src) {
    return fallback ? <>{fallback}</> : null;
  }

  if (loading && !url) {
    return (
      <div className={`bg-zinc-200/70 dark:bg-zinc-800/80 animate-pulse flex items-center justify-center ${className}`}>
        {fallback || null}
      </div>
    );
  }

  if ((error || !url) && fallback) {
    return <>{fallback}</>;
  }

  if (!url) {
    return null;
  }

  return <img src={url} alt={alt} className={className} {...rest} />;
}

interface AuthVideoProps {
  src?: string | null;
  priority?: number;
  scope?: string;
  fileName?: string;
  contentType?: string;
  className?: string;
  controls?: boolean;
  autoPlay?: boolean;
  muted?: boolean;
  playsInline?: boolean;
  preload?: string;
  onClick?: (e: React.MouseEvent) => void;
  posterOverlay?: boolean;
  compact?: boolean;
}

export function AuthVideo({
  src,
  priority = FilePriority.CHAT_AUDIO_VIDEO,
  scope,
  fileName,
  contentType,
  className = '',
  controls = true,
  autoPlay = false,
  muted = false,
  playsInline = true,
  preload = 'auto',
  onClick,
  posterOverlay = false,
  compact = false,
}: AuthVideoProps) {
  const [userRequestedPlay, setUserRequestedPlay] = useState(autoPlay);
  const effectivePriority = userRequestedPlay ? FilePriority.CRITICAL : priority;
  const { url, loading, progress, error, retry } = useAuthFile(src, {
    priority: effectivePriority,
    scope,
    fileName,
    contentType,
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hasSeekedPreviewRef = useRef(false);

  useEffect(() => {
    hasSeekedPreviewRef.current = false;
  }, [url]);

  const paintPreviewFrame = useCallback(() => {
    if (!compact && controls) return;
    const videoEl = videoRef.current;
    if (!videoEl || hasSeekedPreviewRef.current) return;
    if (videoEl.currentTime === 0 && Number.isFinite(videoEl.duration) && videoEl.duration > 0.05) {
      hasSeekedPreviewRef.current = true;
      try {
        videoEl.currentTime = Math.min(0.1, videoEl.duration / 2);
      } catch {
        // ignore seek restrictions
      }
    }
  }, [compact, controls]);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || !url || (!autoPlay && !userRequestedPlay)) return;

    let cancelled = false;
    const playAsync = async () => {
      try {
        await videoEl.play();
      } catch (err: any) {
        if (!cancelled && err?.name === 'NotAllowedError') {
          try {
            videoEl.muted = true;
            await videoEl.play();
          } catch {
            // ignore
          }
        }
      }
    };
    playAsync();

    return () => {
      cancelled = true;
    };
  }, [url, autoPlay, userRequestedPlay]);

  if (!src) return null;

  if (loading && !url) {
    if (compact) {
      return (
        <div
          className={`flex items-center justify-center bg-zinc-900/60 text-white animate-pulse ${className}`}
        >
          <LoaderCircle size={14} className="animate-spin text-white/80" />
        </div>
      );
    }
    return (
      <div
        onClick={(e) => {
          setUserRequestedPlay(true);
          onClick?.(e);
        }}
        className={`flex flex-col items-center justify-center bg-zinc-900/90 text-white gap-2 min-h-[120px] p-4 ${className}`}
      >
        <LoaderCircle size={24} className="animate-spin text-emerald-400" />
        <span className="text-[10px] font-bold tracking-wider uppercase text-zinc-300">
          {progress > 0 ? `Loading Video ${progress}%` : 'Loading Video...'}
        </span>
      </div>
    );
  }

  if (error || !url) {
    if (compact) {
      return (
        <div
          className={`flex items-center justify-center bg-zinc-900/50 text-white/80 ${className}`}
        >
          <Video size={14} />
        </div>
      );
    }
    return (
      <div
        className={`flex flex-col items-center justify-center bg-zinc-900/90 text-white gap-2 min-h-[120px] p-4 ${className}`}
      >
        <AlertCircle size={20} className="text-rose-400" />
        <span className="text-[11px] font-semibold text-zinc-300 text-center">Video unavailable</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            retry();
          }}
          className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold flex items-center gap-1"
        >
          <RefreshCw size={11} /> Retry
        </button>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full flex items-center justify-center">
      <video
        ref={videoRef}
        src={url}
        controls={controls}
        autoPlay={autoPlay}
        muted={muted}
        playsInline={playsInline}
        preload={preload}
        onLoadedMetadata={paintPreviewFrame}
        onLoadedData={paintPreviewFrame}
        onClick={(e) => {
          setUserRequestedPlay(true);
          onClick?.(e);
        }}
        className={className}
      />
      {posterOverlay && (
        <div className="absolute inset-0 bg-black/20 flex items-center justify-center pointer-events-none">
          <Play size={22} className="text-white" fill="currentColor" />
        </div>
      )}
    </div>
  );
}

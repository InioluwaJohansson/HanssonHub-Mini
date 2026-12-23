import React, { useEffect, useRef, useState, useCallback } from 'react';
import Hls from 'hls.js';
import { LoaderCircle, AlertCircle, RefreshCw } from 'lucide-react';
import {
  AUTH_CREDENTIALS_UPDATED_EVENT,
  getCameraHlsUrl,
  getToken,
  refreshLoginToken,
  saveToken,
} from '../utils/api';
import { getDeviceSessionHeaders } from '../utils/deviceInfo';

interface HLSPlayerProps {
  cameraId?: string | number;
  url?: string;
  className?: string;
  autoPlay?: boolean;
  muted?: boolean;
  controls?: boolean;
  compact?: boolean;
}

let pendingCredentialRefresh: Promise<boolean> | null = null;

async function tryRefreshAuthCredentials(): Promise<boolean> {
  if (pendingCredentialRefresh) {
    return pendingCredentialRefresh;
  }

  pendingCredentialRefresh = (async () => {
    try {
      let updated = false;

      if (getToken()) {
        const res = await refreshLoginToken().catch(() => null);
        if (res) {
          const newToken =
            typeof res === 'string'
              ? res
              : res.token ||
                res.Token ||
                res.data?.token ||
                res.Data?.Token ||
                res.result?.token ||
                res.Result?.Token;
          if (newToken && typeof newToken === 'string') {
            saveToken(newToken);
            updated = true;
          }
        }
      }

      return updated;
    } catch {
      return false;
    } finally {
      pendingCredentialRefresh = null;
    }
  })();

  return pendingCredentialRefresh;
}

export default function HLSPlayer({
  cameraId,
  url,
  className = '',
  autoPlay = true,
  muted = true,
  controls = false,
  compact = false,
}: HLSPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const authRefreshAttemptedRef = useRef(false);

  const [reloadSeq, setReloadSeq] = useState(0);
  const [authVersion, setAuthVersion] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isBuffering, setIsBuffering] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const hasCameraId =
    cameraId !== undefined &&
    cameraId !== null &&
    String(cameraId).trim() !== '';

  const effectiveUrl = hasCameraId
    ? getCameraHlsUrl(cameraId!)
    : (url || '').trim();

  const isStaticImage =
    !hasCameraId &&
    Boolean(effectiveUrl) &&
    (/\.(jpg|jpeg|png|gif|webp)(\?.*)?$/i.test(effectiveUrl) ||
      effectiveUrl.includes('unsplash'));

  const handleRetry = useCallback((e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    authRefreshAttemptedRef.current = false;
    setErrorMessage(null);
    setIsLoading(true);
    setReloadSeq((prev) => prev + 1);
  }, []);

  // Recreate / refresh the HLS player whenever JWT token or base URL changes
  useEffect(() => {
    const handleAuthUpdated = () => {
      setAuthVersion((prev) => prev + 1);
    };
    window.addEventListener(AUTH_CREDENTIALS_UPDATED_EVENT, handleAuthUpdated);
    return () => {
      window.removeEventListener(AUTH_CREDENTIALS_UPDATED_EVENT, handleAuthUpdated);
    };
  }, []);

  useEffect(() => {
    if (isStaticImage) {
      setIsLoading(false);
      setIsBuffering(false);
      setErrorMessage(null);
      return;
    }

    const video = videoRef.current;
    if (!video || !effectiveUrl) {
      setIsLoading(false);
      if (!effectiveUrl) {
        setErrorMessage('Stream URL unavailable');
      }
      return;
    }

    let destroyed = false;
    let mediaRecoveryAttempts = 0;
    let networkRecoveryAttempts = 0;

    const clearRetryTimer = () => {
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };

    const disposeHls = () => {
      clearRetryTimer();
      if (hlsRef.current) {
        try {
          hlsRef.current.stopLoad();
          hlsRef.current.detachMedia();
          hlsRef.current.destroy();
        } catch {
          // ignore cleanup errors
        }
        hlsRef.current = null;
      }
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // ignore reset errors
      }
    };

    setIsLoading(true);
    setIsBuffering(false);
    setErrorMessage(null);

    const attemptAutoPlay = () => {
      if (!autoPlay || destroyed) return;
      video.play().catch((err: any) => {
        if (destroyed) return;
        if (err?.name === 'NotAllowedError' && !video.muted) {
          video.muted = true;
          video.play().catch(() => {});
        }
      });
    };

    const onWaiting = () => {
      if (!destroyed) setIsBuffering(true);
    };
    const onPlaying = () => {
      if (!destroyed) {
        setIsLoading(false);
        setIsBuffering(false);
        setErrorMessage(null);
        networkRecoveryAttempts = 0;
        mediaRecoveryAttempts = 0;
      }
    };
    const onCanPlay = () => {
      if (!destroyed) {
        setIsLoading(false);
        setIsBuffering(false);
      }
    };

    video.addEventListener('waiting', onWaiting);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('canplay', onCanPlay);

    const handleOnline = () => {
      if (destroyed) return;
      setErrorMessage(null);
      setIsBuffering(true);
      if (hlsRef.current) {
        hlsRef.current.startLoad(-1);
      } else {
        setReloadSeq((prev) => prev + 1);
      }
    };

    const handleOffline = () => {
      if (destroyed) return;
      setIsBuffering(true);
      setErrorMessage('Network offline. Waiting to reconnect...');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const attachAuthenticatedHeadersXhr = (xhr: XMLHttpRequest) => {
      const token = getToken();
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }
      const deviceHeaders = getDeviceSessionHeaders();
      for (const [key, value] of Object.entries(deviceHeaders)) {
        if (value) {
          xhr.setRequestHeader(key, value);
        }
      }
      xhr.setRequestHeader('accept', '*/*');
    };

    const attachAuthenticatedHeadersFetch = (
      context: { url: string },
      initParams: RequestInit
    ): Request => {
      const headers = new Headers(initParams?.headers || {});
      const token = getToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      const deviceHeaders = getDeviceSessionHeaders();
      for (const [key, value] of Object.entries(deviceHeaders)) {
        if (value) {
          headers.set(key, value);
        }
      }
      headers.set('accept', '*/*');
      return new Request(context.url, { ...initParams, headers });
    };

    const shouldUseHlsJs =
      Hls.isSupported() &&
      (hasCameraId || effectiveUrl.toLowerCase().includes('.m3u8'));

    let nativeMetadataHandler: (() => void) | null = null;
    let nativeErrorHandler: (() => void) | null = null;

    if (shouldUseHlsJs) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        liveSyncDurationCount: 3,
        liveMaxLatencyDurationCount: 10,
        liveDurationInfinity: true,
        backBufferLength: 30,
        startLevel: -1,
        capLevelToPlayerSize: true,
        manifestLoadingTimeOut: 15000,
        manifestLoadingMaxRetry: 4,
        manifestLoadingRetryDelay: 1500,
        levelLoadingTimeOut: 15000,
        levelLoadingMaxRetry: 4,
        levelLoadingRetryDelay: 1500,
        fragLoadingTimeOut: 20000,
        fragLoadingMaxRetry: 4,
        fragLoadingRetryDelay: 1500,
        xhrSetup: (xhr) => {
          attachAuthenticatedHeadersXhr(xhr);
        },
        fetchSetup: (context, initParams) => {
          return attachAuthenticatedHeadersFetch(context, initParams);
        },
      });

      hlsRef.current = hls;

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (destroyed) return;
        setErrorMessage(null);
        attemptAutoPlay();
      });

      hls.on(Hls.Events.FRAG_BUFFERED, () => {
        if (destroyed) return;
        setIsLoading(false);
        setIsBuffering(false);
        setErrorMessage(null);
      });

      hls.on(Hls.Events.ERROR, async (_event, data) => {
        if (destroyed) return;

        if (!data.fatal) {
          if (data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR) {
            setIsBuffering(true);
          }
          return;
        }

        const statusCode = data.response?.code;

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          // Handle expired/missing auth (401/403) once by refreshing session credentials and recreating player
          if ((statusCode === 401 || statusCode === 403) && !authRefreshAttemptedRef.current) {
            authRefreshAttemptedRef.current = true;
            setIsLoading(true);
            const refreshed = await tryRefreshAuthCredentials();
            if (!destroyed && refreshed) {
              setReloadSeq((prev) => prev + 1);
              return;
            }
            if (!destroyed) {
              setIsLoading(false);
              setIsBuffering(false);
              setErrorMessage('Stream authentication required');
            }
            return;
          }

          if (statusCode === 401 || statusCode === 403) {
            setIsLoading(false);
            setIsBuffering(false);
            setErrorMessage('Stream authentication failed');
            return;
          }

          if (!navigator.onLine) {
            setIsLoading(false);
            setIsBuffering(false);
            setErrorMessage('Network offline. Waiting to reconnect...');
            return;
          }

          if (networkRecoveryAttempts < 3) {
            networkRecoveryAttempts += 1;
            const delayMs = networkRecoveryAttempts * 1500;
            setIsBuffering(true);
            clearRetryTimer();
            retryTimerRef.current = window.setTimeout(() => {
              if (!destroyed && hlsRef.current) {
                hlsRef.current.startLoad(-1);
              }
            }, delayMs);
            return;
          }

          setIsLoading(false);
          setIsBuffering(false);
          setErrorMessage(
            statusCode ? `Live stream unavailable (${statusCode})` : 'Live stream connection lost'
          );
          return;
        }

        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          if (mediaRecoveryAttempts === 0) {
            mediaRecoveryAttempts += 1;
            setIsBuffering(true);
            hls.recoverMediaError();
            return;
          }
          if (mediaRecoveryAttempts === 1) {
            mediaRecoveryAttempts += 1;
            setIsBuffering(true);
            hls.swapAudioCodec();
            hls.recoverMediaError();
            return;
          }
          setIsLoading(false);
          setIsBuffering(false);
          setErrorMessage('Playback error occurred');
          return;
        }

        // Unrecoverable fatal error
        disposeHls();
        if (!destroyed) {
          setIsLoading(false);
          setIsBuffering(false);
          setErrorMessage('Unable to play live stream');
        }
      });

      hls.loadSource(effectiveUrl);
      hls.attachMedia(video);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      // Fallback for legacy Apple browsers lacking MSE / ManagedMediaSource
      video.src = effectiveUrl;
      nativeMetadataHandler = () => {
        if (destroyed) return;
        setIsLoading(false);
        setIsBuffering(false);
        attemptAutoPlay();
      };
      nativeErrorHandler = () => {
        if (destroyed) return;
        setIsLoading(false);
        setIsBuffering(false);
        setErrorMessage('Live stream requires MSE browser support for authenticated playback');
      };
      video.addEventListener('loadedmetadata', nativeMetadataHandler);
      video.addEventListener('error', nativeErrorHandler);
    } else {
      video.src = effectiveUrl;
      nativeMetadataHandler = () => {
        if (destroyed) return;
        setIsLoading(false);
        setIsBuffering(false);
        attemptAutoPlay();
      };
      nativeErrorHandler = () => {
        if (destroyed) return;
        setIsLoading(false);
        setIsBuffering(false);
        setErrorMessage('Unable to play camera stream');
      };
      video.addEventListener('loadedmetadata', nativeMetadataHandler);
      video.addEventListener('error', nativeErrorHandler);
    }

    return () => {
      destroyed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('canplay', onCanPlay);
      if (nativeMetadataHandler) {
        video.removeEventListener('loadedmetadata', nativeMetadataHandler);
      }
      if (nativeErrorHandler) {
        video.removeEventListener('error', nativeErrorHandler);
      }
      disposeHls();
    };
  }, [effectiveUrl, autoPlay, isStaticImage, hasCameraId, reloadSeq, authVersion]);

  if (isStaticImage) {
    return (
      <img
        src={effectiveUrl}
        alt="Camera Stream"
        className={`object-cover ${className}`}
      />
    );
  }

  return (
    <div className="relative w-full h-full flex items-center justify-center bg-black overflow-hidden">
      <video
        ref={videoRef}
        className={`w-full h-full ${className}`}
        autoPlay={autoPlay}
        muted={muted}
        controls={controls && !errorMessage}
        playsInline
      />

      {(isLoading || isBuffering) && !errorMessage && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/45 pointer-events-none">
          <LoaderCircle
            size={compact ? 26 : 34}
            className="animate-spin text-purple-400"
          />
          {!compact && (
            <span className="text-[11px] font-black uppercase tracking-widest text-zinc-200">
              {isLoading ? 'Connecting live feed...' : 'Buffering...'}
            </span>
          )}
        </div>
      )}

      {errorMessage && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-zinc-950/90 p-4 text-center">
          <AlertCircle size={compact ? 24 : 32} className="text-rose-400 shrink-0" />
          <p className={`${compact ? 'text-[11px]' : 'text-xs'} font-bold text-zinc-200 max-w-xs`}>
            {errorMessage}
          </p>
          {!compact && (
            <button
              type="button"
              onClick={handleRetry}
              className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw size={13} /> Retry Live Stream
            </button>
          )}
        </div>
      )}
    </div>
  );
}

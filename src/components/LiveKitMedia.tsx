import React, { useEffect, useRef, useState } from 'react';
import { Track } from 'livekit-client';

const QUIET_BAR_HEIGHTS = [6, 6, 6, 6, 6, 6, 6, 6];

export interface LiveKitTrackVideoProps {
  track?: Track | null;
  fallbackStream?: MediaStream | null;
  muted?: boolean;
  className?: string;
  videoRefCallback?: (el: HTMLVideoElement | null) => void;
}

/**
 * Renders a LiveKit video Track via official track.attach(el) / track.detach(el) lifecycle,
 * falling back cleanly to a MediaStream when only a stream reference is available.
 */
export const LiveKitTrackVideo: React.FC<LiveKitTrackVideoProps> = ({
  track,
  fallbackStream,
  muted = true,
  className = 'w-full h-full object-cover',
  videoRefCallback,
}) => {
  const internalRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = internalRef.current;
    if (!el) return;

    el.muted = muted;
    el.playsInline = true;
    el.autoplay = true;

    if (track) {
      try {
        track.attach(el);
        el.muted = muted;
        el.play().catch(() => {});
      } catch {
        if (fallbackStream) {
          el.srcObject = fallbackStream;
          el.play().catch(() => {});
        }
      }

      return () => {
        try {
          track.detach(el);
        } catch {}
        try {
          el.srcObject = null;
        } catch {}
      };
    }

    if (fallbackStream) {
      if (el.srcObject !== fallbackStream) {
        el.srcObject = fallbackStream;
      }
      el.play().catch(() => {});

      return () => {
        try {
          if (el.srcObject === fallbackStream) {
            el.srcObject = null;
          }
        } catch {}
      };
    }

    try {
      el.srcObject = null;
    } catch {}
  }, [track, fallbackStream, muted]);

  return (
    <video
      ref={(el) => {
        internalRef.current = el;
        videoRefCallback?.(el);
      }}
      autoPlay
      playsInline
      muted={muted}
      className={className}
    />
  );
};

/**
 * Computes 8 real-time voice modulation bar heights (in px) from a remote participant's
 * received live audio track via Web Audio AnalyserNode, falling back to LiveKit speaker
 * amplitude when AudioContext is suspended and resting flat when silent or muted.
 */
export const useRemoteVoiceModulationBars = (
  audioTrack: Track | null | undefined,
  fallbackStream: MediaStream | null | undefined,
  fallbackSpeakerLevels: number[] | undefined,
  isActive: boolean,
  isRemoteMuted?: boolean
): number[] => {
  const [bars, setBars] = useState<number[]>(QUIET_BAR_HEIGHTS);
  const fallbackRef = useRef<number[] | undefined>(fallbackSpeakerLevels);
  fallbackRef.current = fallbackSpeakerLevels;

  const liveMediaTrack =
    (audioTrack?.mediaStreamTrack?.readyState === 'live'
      ? audioTrack.mediaStreamTrack
      : null) ??
    fallbackStream?.getAudioTracks().find((t) => t.readyState === 'live') ??
    null;

  const liveTrackId = liveMediaTrack?.id || '';

  useEffect(() => {
    if (!isActive || isRemoteMuted || !liveMediaTrack) {
      setBars(QUIET_BAR_HEIGHTS);
      return;
    }

    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;

    if (!AudioCtx) {
      return;
    }

    let cancelled = false;
    let rafId: number | null = null;
    let ctx: AudioContext | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let analyser: AnalyserNode | null = null;

    try {
      ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const stream = new MediaStream([liveMediaTrack]);
      source = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.65;
      // Connect strictly to analyser (never destination) to measure incoming audio without echoing
      source.connect(analyser);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const timeData = new Uint8Array(analyser.frequencyBinCount);
      const voiceBinIndices = [1, 2, 3, 5, 7, 9, 11, 14];
      let lastUpdate = 0;

      const tick = (now: number) => {
        if (cancelled) return;
        if (now - lastUpdate >= 34 && analyser && ctx) {
          lastUpdate = now;

          if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
          }

          analyser.getByteFrequencyData(freqData);
          analyser.getByteTimeDomainData(timeData);

          let rmsSum = 0;
          for (let i = 0; i < timeData.length; i++) {
            const centered = (timeData[i] - 128) / 128;
            rmsSum += centered * centered;
          }
          const rms = Math.sqrt(rmsSum / Math.max(1, timeData.length));

          let peakFreq = 0;
          for (let i = 0; i < freqData.length; i++) {
            if (freqData[i] > peakFreq) peakFreq = freqData[i];
          }

          if (peakFreq < 4 && rms < 0.008 && fallbackRef.current && fallbackRef.current.length > 0) {
            const fb = fallbackRef.current;
            const shaped = [
              fb[0] ?? 10,
              fb[1] ?? 16,
              fb[2] ?? 20,
              fb[3] ?? 24,
              fb[4] ?? 22,
              fb[2] ?? 18,
              fb[1] ?? 14,
              fb[0] ?? 10,
            ].map((v) => Math.max(6, Math.min(38, Math.round(v * 1.4))));
            setBars(shaped);
          } else {
            const nextBars = voiceBinIndices.map((binIdx, idx) => {
              const binVal = freqData[Math.min(binIdx, freqData.length - 1)] || 0;
              const neighborVal = freqData[Math.min(binIdx + 1, freqData.length - 1)] || 0;
              const combined = (binVal * 0.72 + neighborVal * 0.28) / 255;
              const boosted = Math.min(1, combined * 1.6 + rms * 1.1);
              if (boosted < 0.04) return 6;
              // Slight bell-curve weighting so center bars stay responsive to vocal formants
              const weight = 0.85 + Math.sin(((idx + 1) / 9) * Math.PI) * 0.35;
              return Math.max(6, Math.min(40, Math.round(6 + boosted * 34 * weight)));
            });
            setBars(nextBars);
          }
        }
        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);
    } catch {
      // Fall back cleanly if browser restricts MediaStreamAudioSourceNode
      setBars(QUIET_BAR_HEIGHTS);
    }

    return () => {
      cancelled = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      try {
        source?.disconnect();
      } catch {}
      try {
        analyser?.disconnect();
      } catch {}
      try {
        ctx?.close().catch(() => {});
      } catch {}
    };
  }, [isActive, isRemoteMuted, liveTrackId, liveMediaTrack]);

  return bars;
};

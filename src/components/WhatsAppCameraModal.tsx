import React, { useEffect, useRef, useState, useCallback } from 'react';
import { X, RefreshCw, Zap, ZapOff, Image as ImageIcon, Camera, Video, AlertCircle } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';

interface WhatsAppCameraModalProps {
  open: boolean;
  onClose: () => void;
  onCaptured: (file: File) => void;
  onOpenGallery: () => void;
}

const MAX_VIDEO_SECONDS = 60;

export function WhatsAppCameraModal({
  open,
  onClose,
  onCaptured,
  onOpenGallery,
}: WhatsAppCameraModalProps) {
  const [mode, setMode] = useState<'photo' | 'video'>('photo');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [flashOn, setFlashOn] = useState(false);
  const [supportsTorch, setSupportsTorch] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [flashBlink, setFlashBlink] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const startedHoldRecordRef = useRef(false);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  const stopStream = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
    mediaRecorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      streamRef.current = null;
    }
    setIsRecording(false);
    setRecordingSeconds(0);
    setFlashOn(false);
    setSupportsTorch(false);
  }, []);

  const startCamera = useCallback(
    async (facing: 'environment' | 'user') => {
      stopStream();
      setCameraError(null);
      setIsStarting(true);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setIsStarting(false);
        setCameraError('Live camera is unavailable on this browser. Use device camera below.');
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
            audio: true,
          });
        } catch {
          // Retry video-only if microphone permission was denied
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facing } },
            audio: false,
          });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack && typeof (videoTrack as any).getCapabilities === 'function') {
          const caps = (videoTrack as any).getCapabilities();
          setSupportsTorch(Boolean(caps && caps.torch));
        }
      } catch (err: any) {
        setCameraError(
          err?.name === 'NotAllowedError'
            ? 'Camera permission denied. Allow camera access or use your device camera below.'
            : 'Could not start camera preview. Use your device camera below.'
        );
      } finally {
        setIsStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      setMode('photo');
      return;
    }
    startCamera(facingMode);
    return () => {
      stopStream();
    };
  }, [open, facingMode, startCamera, stopStream]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !supportsTorch) return;
    const next = !flashOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as any] });
      setFlashOn(next);
      triggerHaptic('light');
    } catch {}
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    triggerHaptic('medium');
    setFlashBlink(true);
    window.setTimeout(() => setFlashBlink(false), 160);

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `photo_${Date.now()}.jpg`, { type: 'image/jpeg' });
        stopStream();
        onCaptured(file);
      },
      'image/jpeg',
      0.92
    );
  };

  const stopVideoRecording = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {}
    }
    setIsRecording(false);
  }, []);

  const startVideoRecording = () => {
    const stream = streamRef.current;
    if (!stream || isRecording) return;
    chunksRef.current = [];

    const preferredTypes = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4',
    ];
    let mimeType = '';
    for (const type of preferredTypes) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) {
        mimeType = type;
        break;
      }
    }

    try {
      const rec = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      rec.onstop = () => {
        const finalMime = rec.mimeType || mimeType || 'video/webm';
        const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        if (blob.size > 0) {
          const file = new File([blob], `video_${Date.now()}.${ext}`, { type: finalMime });
          stopStream();
          onCaptured(file);
        }
      };

      mediaRecorderRef.current = rec;
      rec.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);
      triggerHaptic('medium');

      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev + 1 >= MAX_VIDEO_SECONDS) {
            stopVideoRecording();
            return MAX_VIDEO_SECONDS;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      setCameraError('Video recording is not supported on this browser.');
    }
  };

  const handleShutterPointerDown = () => {
    if (mode === 'photo' && !isRecording && !cameraError) {
      startedHoldRecordRef.current = false;
      holdTimerRef.current = window.setTimeout(() => {
        startedHoldRecordRef.current = true;
        startVideoRecording();
      }, 360);
    }
  };

  const handleShutterPointerUp = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (startedHoldRecordRef.current) {
      startedHoldRecordRef.current = false;
      stopVideoRecording();
    }
  };

  const handleShutterClick = () => {
    if (cameraError) {
      fallbackInputRef.current?.click();
      return;
    }
    if (startedHoldRecordRef.current) return;
    if (mode === 'video') {
      if (isRecording) stopVideoRecording();
      else startVideoRecording();
    } else if (!isRecording) {
      capturePhoto();
    }
  };

  const handleFallbackFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      stopStream();
      onCaptured(file);
    }
  };

  if (!open) return null;

  const formattedTime = `${Math.floor(recordingSeconds / 60)}:${(recordingSeconds % 60)
    .toString()
    .padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 z-[240] bg-black flex flex-col select-none">
      {/* Hidden native camera fallback input */}
      <input
        ref={fallbackInputRef}
        type="file"
        accept={mode === 'video' ? 'video/*' : 'image/*'}
        capture={facingMode === 'user' ? 'user' : 'environment'}
        className="hidden"
        onChange={handleFallbackFile}
      />

      {/* Live Viewfinder */}
      <div className="relative flex-1 min-h-0 overflow-hidden bg-black flex items-center justify-center">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
        />

        {/* Shutter Flash Effect */}
        {flashBlink && <div className="absolute inset-0 bg-white/85 pointer-events-none z-20" />}

        {/* Top Bar */}
        <div className="absolute top-0 left-0 right-0 pt-safe px-4 py-3 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent z-10">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              stopStream();
              onClose();
            }}
            className="w-10 h-10 rounded-full bg-black/35 text-white flex items-center justify-center hover:bg-black/55 cursor-pointer"
            aria-label="Close camera"
          >
            <X size={22} />
          </button>

          {isRecording && (
            <div className="px-3 py-1 rounded-full bg-rose-600 text-white text-xs font-bold tabular-nums flex items-center gap-1.5 shadow-md">
              <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
              {formattedTime}
            </div>
          )}

          <button
            type="button"
            onClick={toggleTorch}
            disabled={!supportsTorch}
            className="w-10 h-10 rounded-full bg-black/35 text-white flex items-center justify-center hover:bg-black/55 disabled:opacity-40 cursor-pointer"
            aria-label="Toggle flash"
            title={supportsTorch ? 'Toggle flash' : 'Flash unavailable'}
          >
            {flashOn ? <Zap size={20} className="text-amber-300" /> : <ZapOff size={20} />}
          </button>
        </div>

        {/* Fallback error card */}
        {cameraError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-zinc-950/90 z-10 gap-4">
            <div className="w-14 h-14 rounded-full bg-white/10 text-rose-400 flex items-center justify-center">
              <AlertCircle size={28} />
            </div>
            <p className="text-sm text-zinc-200 max-w-xs leading-relaxed">{cameraError}</p>
            <button
              type="button"
              onClick={() => fallbackInputRef.current?.click()}
              className="px-5 py-2.5 rounded-full bg-[#00A884] hover:bg-[#019676] text-white text-xs font-bold flex items-center gap-2 shadow-lg cursor-pointer"
            >
              {mode === 'video' ? <Video size={16} /> : <Camera size={16} />}
              Open Device {mode === 'video' ? 'Video Camera' : 'Camera'}
            </button>
          </div>
        )}

        {isStarting && !cameraError && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-10 h-10 rounded-full border-2 border-white/30 border-t-white animate-spin" />
          </div>
        )}
      </div>

      {/* Bottom WhatsApp Shutter Controls */}
      <div className="bg-black/95 px-6 pt-4 pb-safe flex flex-col items-center gap-4">
        <div className="w-full max-w-sm flex items-center justify-between">
          {/* Gallery Shortcut */}
          <button
            type="button"
            disabled={isRecording}
            onClick={() => {
              triggerHaptic('light');
              stopStream();
              onClose();
              onOpenGallery();
            }}
            className="w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center disabled:opacity-40 cursor-pointer"
            aria-label="Open gallery"
          >
            <ImageIcon size={21} />
          </button>

          {/* Main Shutter Button (Tap for Photo / Hold or Video mode to record) */}
          <button
            type="button"
            onPointerDown={handleShutterPointerDown}
            onPointerUp={handleShutterPointerUp}
            onPointerCancel={handleShutterPointerUp}
            onClick={handleShutterClick}
            className="relative w-[74px] h-[74px] rounded-full border-4 border-white flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
            aria-label={
              isRecording ? 'Stop recording' : mode === 'video' ? 'Start video recording' : 'Take photo'
            }
          >
            {isRecording ? (
              <span className="w-7 h-7 rounded-md bg-rose-500 shadow-lg" />
            ) : mode === 'video' ? (
              <span className="w-14 h-14 rounded-full bg-rose-500 transition-all" />
            ) : (
              <span className="w-14 h-14 rounded-full bg-white transition-all" />
            )}
          </button>

          {/* Flip Camera */}
          <button
            type="button"
            disabled={isRecording}
            onClick={() => {
              triggerHaptic('light');
              setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
            }}
            className="w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center disabled:opacity-40 cursor-pointer"
            aria-label="Switch camera"
          >
            <RefreshCw size={20} />
          </button>
        </div>

        {/* Video / Photo Mode Switcher */}
        <div className="flex flex-col items-center gap-1.5 pb-2">
          <div className="flex items-center gap-4">
            <button
              type="button"
              disabled={isRecording}
              onClick={() => {
                triggerHaptic('light');
                setMode('video');
              }}
              className={`px-3.5 py-1 rounded-full text-[11px] font-bold tracking-wider uppercase transition-colors cursor-pointer ${
                mode === 'video' ? 'bg-white/20 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Video
            </button>
            <button
              type="button"
              disabled={isRecording}
              onClick={() => {
                triggerHaptic('light');
                setMode('photo');
              }}
              className={`px-3.5 py-1 rounded-full text-[11px] font-bold tracking-wider uppercase transition-colors cursor-pointer ${
                mode === 'photo' ? 'bg-white/20 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Photo
            </button>
          </div>
          {!isRecording && !cameraError && mode === 'photo' && (
            <p className="text-[11px] text-zinc-400">Hold for video, tap for photo</p>
          )}
        </div>
      </div>
    </div>
  );
}

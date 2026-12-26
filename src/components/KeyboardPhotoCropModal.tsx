import React, { useState, useRef } from 'react';
import { X, Check, ZoomIn, Move, SunMedium } from 'lucide-react';
import { renderCroppedKeyboardPhoto } from '../utils/keyboardPreferences';
import { triggerHaptic } from '../utils/haptics';

interface KeyboardPhotoCropModalProps {
  imageSrc: string;
  onCancel: () => void;
  onConfirm: (croppedDataUrl: string, overlayDim: number, keyOpacity: number) => void;
}

export function KeyboardPhotoCropModal({
  imageSrc,
  onCancel,
  onConfirm,
}: KeyboardPhotoCropModalProps) {
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0); // -1 to 1
  const [panY, setPanY] = useState(0); // -1 to 1
  const [overlayDim, setOverlayDim] = useState(0.32);
  const [keyOpacity, setKeyOpacity] = useState(0.42);
  const [isSaving, setIsSaving] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; startPanX: number; startPanY: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      startPanX: panX,
      startPanY: panY,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    const sensitivity = Math.max(80, rect.width * 0.45);
    const nextX = Math.max(-1, Math.min(1, dragStartRef.current.startPanX + dx / sensitivity));
    const nextY = Math.max(-1, Math.min(1, dragStartRef.current.startPanY + dy / sensitivity));
    setPanX(nextX);
    setPanY(nextY);
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
  };

  const handleApply = () => {
    if (!imgRef.current) return;
    setIsSaving(true);
    triggerHaptic('medium');
    try {
      const dataUrl = renderCroppedKeyboardPhoto(imgRef.current, zoom, panX, panY, 860, 560);
      onConfirm(dataUrl, overlayDim, keyOpacity);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[220] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-zinc-900 rounded-3xl border border-slate-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-100 dark:border-zinc-800 flex items-center justify-between">
          <div>
            <h4 className="text-sm font-black text-slate-900 dark:text-zinc-100">
              Resize Keyboard Photo
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              Drag to reposition and adjust zoom &amp; brightness
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 cursor-pointer"
            aria-label="Cancel resize"
          >
            <X size={18} />
          </button>
        </div>

        {/* Crop / Resize Preview Frame */}
        <div className="p-4 flex flex-col gap-4">
          <div
            ref={frameRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative w-full aspect-[16/10] rounded-2xl overflow-hidden border-2 border-blue-500/70 bg-zinc-950 cursor-grab active:cursor-grabbing select-none touch-none shadow-inner"
          >
            <img
              ref={imgRef}
              src={imageSrc}
              alt="Crop keyboard theme"
              draggable={false}
              style={{
                transform: `translate(${panX * 22 * zoom}%, ${panY * 22 * zoom}%) scale(${zoom})`,
                transformOrigin: 'center center',
              }}
              className="w-full h-full object-cover pointer-events-none select-none transition-transform duration-75"
            />
            {/* Brightness dim preview */}
            <div
              className="absolute inset-0 bg-black pointer-events-none"
              style={{ opacity: overlayDim }}
            />
            {/* Mini simulated key grid overlay so user sees exact key placement */}
            <div className="absolute inset-0 p-2.5 flex flex-col justify-end gap-1.5 pointer-events-none">
              <div className="flex gap-1">
                {Array.from({ length: 10 }).map((_, i) => (
                  <div
                    key={`r1-${i}`}
                    style={{ backgroundColor: `rgba(24,24,27,${keyOpacity})` }}
                    className="flex-1 h-5 rounded border border-white/25"
                  />
                ))}
              </div>
              <div className="flex gap-1 px-[5%]">
                {Array.from({ length: 9 }).map((_, i) => (
                  <div
                    key={`r2-${i}`}
                    style={{ backgroundColor: `rgba(24,24,27,${keyOpacity})` }}
                    className="flex-1 h-5 rounded border border-white/25"
                  />
                ))}
              </div>
              <div className="flex gap-1 px-[10%]">
                {Array.from({ length: 7 }).map((_, i) => (
                  <div
                    key={`r3-${i}`}
                    style={{ backgroundColor: `rgba(24,24,27,${keyOpacity})` }}
                    className="flex-1 h-5 rounded border border-white/25"
                  />
                ))}
              </div>
              <div className="flex gap-1">
                <div style={{ backgroundColor: `rgba(39,39,42,${keyOpacity + 0.1})` }} className="w-[16%] h-5 rounded-full border border-white/25" />
                <div style={{ backgroundColor: `rgba(24,24,27,${keyOpacity})` }} className="flex-1 h-5 rounded border border-white/25" />
                <div style={{ backgroundColor: 'rgba(168,199,250,0.85)' }} className="w-[16%] h-5 rounded-full border border-white/25" />
              </div>
            </div>

            <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/55 text-white text-[10px] font-semibold flex items-center gap-1 pointer-events-none">
              <Move size={11} />
              Drag to position
            </div>
          </div>

          {/* Sliders */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-zinc-200">
                <span className="flex items-center gap-1.5">
                  <ZoomIn size={14} className="text-blue-500" /> Resize / Zoom
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                  {zoom.toFixed(1)}×
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={zoom}
                onChange={(e) => setZoom(parseFloat(e.target.value))}
                className="w-full accent-blue-500 cursor-pointer"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-zinc-200">
                <span className="flex items-center gap-1.5">
                  <SunMedium size={14} className="text-blue-500" /> Background Dimness
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                  {Math.round(overlayDim * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.75}
                step={0.05}
                value={overlayDim}
                onChange={(e) => setOverlayDim(parseFloat(e.target.value))}
                className="w-full accent-blue-500 cursor-pointer"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-zinc-200">
                <span>Key Opacity</span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                  {Math.round(keyOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.2}
                max={0.85}
                step={0.05}
                value={keyOpacity}
                onChange={(e) => setKeyOpacity(parseFloat(e.target.value))}
                className="w-full accent-blue-500 cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleApply}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
          >
            <Check size={14} strokeWidth={2.5} />
            {isSaving ? 'Applying...' : 'Apply Theme'}
          </button>
        </div>
      </div>
    </div>
  );
}

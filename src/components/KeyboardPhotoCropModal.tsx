import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Check, Crop, SunMedium, RotateCcw } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';

interface KeyboardPhotoCropModalProps {
  imageSrc: string;
  onCancel: () => void;
  onConfirm: (croppedDataUrl: string, overlayDim: number, keyOpacity: number) => void;
}

const CROP_ASPECT = 16 / 10; // Keyboard width / height ratio

interface CropRect {
  // Normalized 0..1 relative to rendered image box
  x: number;
  y: number;
  w: number;
  h: number;
}

type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | null;

export function KeyboardPhotoCropModal({
  imageSrc,
  onCancel,
  onConfirm,
}: KeyboardPhotoCropModalProps) {
  const [overlayDim, setOverlayDim] = useState(0.32);
  const [keyOpacity, setKeyOpacity] = useState(0.42);
  const [isSaving, setIsSaving] = useState(false);

  // Draggable bottom sheet dismiss state (matches ChatThemeEditor)
  const [sheetDragY, setSheetDragY] = useState(0);
  const [isSheetDragging, setIsSheetDragging] = useState(false);
  const sheetDragStartYRef = useRef<number | null>(null);

  const handleSheetDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    sheetDragStartYRef.current = e.clientY;
    setIsSheetDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handleSheetDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (sheetDragStartYRef.current === null) return;
    const dy = Math.max(0, e.clientY - sheetDragStartYRef.current);
    setSheetDragY(dy);
  };

  const handleSheetDragEnd = () => {
    if (sheetDragStartYRef.current === null) return;
    const finalY = sheetDragY;
    sheetDragStartYRef.current = null;
    setIsSheetDragging(false);
    if (finalY >= 85) {
      setSheetDragY(0);
      onCancel();
    } else {
      setSheetDragY(0);
    }
  };

  // Natural image dimensions & rendered box dimensions inside the stage
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [crop, setCrop] = useState<CropRect>({ x: 0.1, y: 0.15, w: 0.8, h: 0.5 });

  const imgRef = useRef<HTMLImageElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    handle: DragHandle;
    startX: number;
    startY: number;
    startCrop: CropRect;
  } | null>(null);

  // Measure rendered image area (letterboxed cleanly inside the stage so entire image is visible)
  const updateStageSize = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setStageSize({ w: rect.width, h: rect.height });
  }, []);

  useEffect(() => {
    updateStageSize();
    window.addEventListener('resize', updateStageSize);
    return () => window.removeEventListener('resize', updateStageSize);
  }, [updateStageSize]);

  // Compute the exact rendered pixel box of the full image inside the stage
  const imgBox = (() => {
    if (!naturalSize || stageSize.w <= 0 || stageSize.h <= 0) {
      return { left: 0, top: 0, width: stageSize.w || 320, height: stageSize.h || 240 };
    }
    const imgRatio = naturalSize.w / naturalSize.h;
    const stageRatio = stageSize.w / stageSize.h;
    let width: number;
    let height: number;
    if (imgRatio > stageRatio) {
      width = stageSize.w;
      height = stageSize.w / imgRatio;
    } else {
      height = stageSize.h;
      width = stageSize.h * imgRatio;
    }
    return {
      left: (stageSize.w - width) / 2,
      top: (stageSize.h - height) / 2,
      width,
      height,
    };
  })();

  const resetCropToCenter = useCallback((natW: number, natH: number) => {
    // Aspect ratio in normalized image coordinates: (w * natW) / (h * natH) = CROP_ASPECT
    const imgRatio = natW / Math.max(1, natH);
    let w = 0.92;
    let h = (w * imgRatio) / CROP_ASPECT;
    if (h > 0.92) {
      h = 0.92;
      w = (h * CROP_ASPECT) / imgRatio;
    }
    w = Math.min(1, Math.max(0.15, w));
    h = Math.min(1, Math.max(0.15, h));
    setCrop({
      x: (1 - w) / 2,
      y: (1 - h) / 2,
      w,
      h,
    });
  }, []);

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
      updateStageSize();
      resetCropToCenter(img.naturalWidth, img.naturalHeight);
    }
  };

  const startDrag = (handle: DragHandle, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...crop },
    };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !naturalSize || imgBox.width <= 0 || imgBox.height <= 0) return;

    const dxNorm = (e.clientX - drag.startX) / imgBox.width;
    const dyNorm = (e.clientY - drag.startY) / imgBox.height;
    const s = drag.startCrop;
    const imgRatio = naturalSize.w / Math.max(1, naturalSize.h);
    const minW = 0.2;

    if (drag.handle === 'move') {
      const nextX = Math.max(0, Math.min(1 - s.w, s.x + dxNorm));
      const nextY = Math.max(0, Math.min(1 - s.h, s.y + dyNorm));
      setCrop({ x: nextX, y: nextY, w: s.w, h: s.h });
      return;
    }

    // Resize from corner while maintaining exact keyboard aspect ratio
    const maxWFromRight = s.x + s.w;
    const maxWFromLeft = 1 - s.x;
    const maxHFromBottom = s.y + s.h;
    const maxHFromTop = 1 - s.y;

    const clampDims = (rawW: number, limitW: number, limitH: number) => {
      const maxWByH = (limitH * CROP_ASPECT) / imgRatio;
      const w = Math.max(minW, Math.min(limitW, maxWByH, rawW));
      const h = (w * imgRatio) / CROP_ASPECT;
      return { w, h };
    };

    if (drag.handle === 'se') {
      const proposedW = s.w + dxNorm;
      const proposedWFromY = ((s.h + dyNorm) * CROP_ASPECT) / imgRatio;
      const targetW = Math.abs(dxNorm) >= Math.abs(dyNorm) ? proposedW : proposedWFromY;
      const { w, h } = clampDims(targetW, maxWFromLeft, maxHFromTop);
      setCrop({ x: s.x, y: s.y, w, h });
    } else if (drag.handle === 'sw') {
      const proposedW = s.w - dxNorm;
      const proposedWFromY = ((s.h + dyNorm) * CROP_ASPECT) / imgRatio;
      const targetW = Math.abs(dxNorm) >= Math.abs(dyNorm) ? proposedW : proposedWFromY;
      const { w, h } = clampDims(targetW, maxWFromRight, maxHFromTop);
      setCrop({ x: s.x + s.w - w, y: s.y, w, h });
    } else if (drag.handle === 'ne') {
      const proposedW = s.w + dxNorm;
      const proposedWFromY = ((s.h - dyNorm) * CROP_ASPECT) / imgRatio;
      const targetW = Math.abs(dxNorm) >= Math.abs(dyNorm) ? proposedW : proposedWFromY;
      const { w, h } = clampDims(targetW, maxWFromLeft, maxHFromBottom);
      setCrop({ x: s.x, y: s.y + s.h - h, w, h });
    } else if (drag.handle === 'nw') {
      const proposedW = s.w - dxNorm;
      const proposedWFromY = ((s.h - dyNorm) * CROP_ASPECT) / imgRatio;
      const targetW = Math.abs(dxNorm) >= Math.abs(dyNorm) ? proposedW : proposedWFromY;
      const { w, h } = clampDims(targetW, maxWFromRight, maxHFromBottom);
      setCrop({ x: s.x + s.w - w, y: s.y + s.h - h, w, h });
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleApply = () => {
    const img = imgRef.current;
    if (!img || !naturalSize) return;
    setIsSaving(true);
    triggerHaptic('medium');
    try {
      const outWidth = 960;
      const outHeight = Math.round(outWidth / CROP_ASPECT); // 600px
      const canvas = document.createElement('canvas');
      canvas.width = outWidth;
      canvas.height = outHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const sx = Math.max(0, Math.round(crop.x * naturalSize.w));
        const sy = Math.max(0, Math.round(crop.y * naturalSize.h));
        const sw = Math.max(1, Math.min(naturalSize.w - sx, Math.round(crop.w * naturalSize.w)));
        const sh = Math.max(1, Math.min(naturalSize.h - sy, Math.round(crop.h * naturalSize.h)));
        ctx.fillStyle = '#09090b';
        ctx.fillRect(0, 0, outWidth, outHeight);
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outWidth, outHeight);
        onConfirm(canvas.toDataURL('image/jpeg', 0.88), overlayDim, keyOpacity);
      } else {
        onConfirm(imageSrc, overlayDim, keyOpacity);
      }
    } finally {
      setIsSaving(false);
    }
  };

  // Crop rectangle in pixel coords inside the stage
  const cropPx = {
    left: imgBox.left + crop.x * imgBox.width,
    top: imgBox.top + crop.y * imgBox.height,
    width: crop.w * imgBox.width,
    height: crop.h * imgBox.height,
  };

  return (
    <div
      onClick={onCancel}
      className="fixed inset-0 z-[220] bg-black/50 backdrop-blur-[2px] flex flex-col justify-end"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          transform: sheetDragY > 0 ? `translateY(${sheetDragY}px)` : undefined,
          transition: isSheetDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="w-full max-h-[82vh] bg-white dark:bg-[#111B21] rounded-t-3xl border-t border-black/10 dark:border-white/10 shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Draggable horizontal bar to drag down and close */}
        <div
          onPointerDown={handleSheetDragStart}
          onPointerMove={handleSheetDragMove}
          onPointerUp={handleSheetDragEnd}
          onPointerCancel={handleSheetDragEnd}
          className="w-full pt-2.5 pb-1.5 flex items-center justify-center shrink-0 touch-none cursor-grab active:cursor-grabbing select-none"
          aria-label="Drag down to close"
          role="button"
        >
          <div className="w-11 h-1.5 rounded-full bg-zinc-300 dark:bg-zinc-600" />
        </div>

        {/* Header */}
        <div className="px-4 pt-1 pb-2.5 border-b border-slate-100 dark:border-white/10 flex items-center justify-between shrink-0">
          <div className="min-w-0">
            <h4 className="text-sm font-black text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
              <Crop size={15} className="text-[#00A884]" />
              Crop Keyboard Background
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              Drag the box or corners to select the part you want
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {naturalSize && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  resetCropToCenter(naturalSize.w, naturalSize.h);
                }}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 cursor-pointer"
                title="Reset crop"
                aria-label="Reset crop"
              >
                <RotateCcw size={16} />
              </button>
            )}
            <button
              type="button"
              disabled={isSaving || !naturalSize}
              onClick={handleApply}
              className="w-9 h-9 rounded-full bg-[#00A884] hover:brightness-110 active:scale-95 text-white flex items-center justify-center shadow-sm cursor-pointer transition-all disabled:opacity-50"
              title="Apply crop"
              aria-label="Apply crop"
            >
              <Check size={18} strokeWidth={2.75} />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="p-4 flex flex-col gap-3.5 overflow-y-auto">
          {/* Interactive Full-Image Crop Stage */}
          <div
            ref={stageRef}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative w-full h-[260px] rounded-2xl overflow-hidden bg-zinc-950 select-none touch-none border border-slate-200/20 shadow-inner"
          >
            {/* Full image fitted cleanly inside stage */}
            <img
              ref={imgRef}
              src={imageSrc}
              alt="Select crop area"
              onLoad={handleImageLoad}
              draggable={false}
              style={{
                position: 'absolute',
                left: imgBox.left,
                top: imgBox.top,
                width: imgBox.width,
                height: imgBox.height,
              }}
              className="pointer-events-none select-none object-fill"
            />

            {/* Draggable & Resizable Crop Box */}
            {naturalSize && (
              <div
                onPointerDown={(e) => startDrag('move', e)}
                style={{
                  left: cropPx.left,
                  top: cropPx.top,
                  width: cropPx.width,
                  height: cropPx.height,
                  boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.58)',
                }}
                className="absolute border-2 border-white rounded-lg cursor-move touch-none z-10"
              >
                {/* Live brightness dimness inside selection */}
                <div
                  className="absolute inset-0 bg-black rounded-[6px] pointer-events-none"
                  style={{ opacity: overlayDim }}
                />

                {/* Subtle rule-of-thirds grid lines */}
                <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 rounded-[6px] overflow-hidden">
                  {Array.from({ length: 9 }).map((_, idx) => (
                    <div key={idx} className="border border-white/20" />
                  ))}
                </div>

                {/* Corner Resize Handles */}
                {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => {
                  const posClass =
                    corner === 'nw'
                      ? '-top-2.5 -left-2.5 cursor-nwse-resize'
                      : corner === 'ne'
                      ? '-top-2.5 -right-2.5 cursor-nesw-resize'
                      : corner === 'sw'
                      ? '-bottom-2.5 -left-2.5 cursor-nesw-resize'
                      : '-bottom-2.5 -right-2.5 cursor-nwse-resize';
                  return (
                    <div
                      key={corner}
                      onPointerDown={(e) => startDrag(corner, e)}
                      className={`absolute ${posClass} w-6 h-6 flex items-center justify-center touch-none z-20`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full bg-white border-2 border-blue-500 shadow-md" />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Live Cropped Result Preview with Key Placement */}
          {naturalSize && (
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Selected Keyboard Preview
              </span>
              <div className="relative w-full aspect-[16/10] max-h-[118px] rounded-xl overflow-hidden border border-slate-200 dark:border-zinc-700 bg-zinc-950">
                <img
                  src={imageSrc}
                  alt="Cropped preview"
                  draggable={false}
                  style={{
                    position: 'absolute',
                    width: `${(1 / crop.w) * 100}%`,
                    height: `${(1 / crop.h) * 100}%`,
                    left: `${-(crop.x / crop.w) * 100}%`,
                    top: `${-(crop.y / crop.h) * 100}%`,
                    maxWidth: 'none',
                  }}
                  className="pointer-events-none select-none"
                />
                <div
                  className="absolute inset-0 bg-black pointer-events-none"
                  style={{ opacity: overlayDim }}
                />
                <div className="absolute inset-0 p-2 flex flex-col justify-end gap-1 pointer-events-none">
                  <div className="flex gap-0.5">
                    {Array.from({ length: 10 }).map((_, i) => (
                      <div
                        key={`p1-${i}`}
                        style={{ backgroundColor: `rgba(24,24,27,${keyOpacity})` }}
                        className="flex-1 h-4 rounded-[3px] border border-white/25"
                      />
                    ))}
                  </div>
                  <div className="flex gap-0.5 px-[5%]">
                    {Array.from({ length: 9 }).map((_, i) => (
                      <div
                        key={`p2-${i}`}
                        style={{ backgroundColor: `rgba(24,24,27,${keyOpacity})` }}
                        className="flex-1 h-4 rounded-[3px] border border-white/25"
                      />
                    ))}
                  </div>
                  <div className="flex gap-0.5 px-[10%]">
                    {Array.from({ length: 7 }).map((_, i) => (
                      <div
                        key={`p3-${i}`}
                        style={{ backgroundColor: `rgba(24,24,27,${keyOpacity})` }}
                        className="flex-1 h-4 rounded-[3px] border border-white/25"
                      />
                    ))}
                  </div>
                  <div className="flex gap-0.5">
                    <div style={{ backgroundColor: `rgba(39,39,42,${Math.min(0.95, keyOpacity + 0.1)})` }} className="w-[16%] h-4 rounded-full border border-white/25" />
                    <div style={{ backgroundColor: `rgba(24,24,27,${keyOpacity})` }} className="flex-1 h-4 rounded-[3px] border border-white/25" />
                    <div style={{ backgroundColor: 'rgba(168,199,250,0.88)' }} className="w-[16%] h-4 rounded-full border border-white/25" />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Sliders */}
          <div className="flex flex-col gap-2.5">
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
      </div>
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';

interface CircularColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
  size?: number;
}

const hslToHex = (h: number, s: number, l: number): string => {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c; g = x; b = 0;
  } else if (h < 120) {
    r = x; g = c; b = 0;
  } else if (h < 180) {
    r = 0; g = c; b = x;
  } else if (h < 240) {
    r = 0; g = x; b = c;
  } else if (h < 300) {
    r = x; g = 0; b = c;
  } else {
    r = c; g = 0; b = x;
  }
  const toByte = (v: number) =>
    Math.max(0, Math.min(255, Math.round((v + m) * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`.toUpperCase();
};

const hexToHsl = (hex: string): { h: number; s: number; l: number } | null => {
  const clean = hex.trim().replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) * 60; break;
      case g: h = ((b - r) / d + 2) * 60; break;
      case b: h = ((r - g) / d + 4) * 60; break;
    }
  }
  return { h, s, l };
};

// Maps normalized radius (0 = center white, 0.52 = vivid color, 1 = deep dark shade) to (s, l)
const radiusToSL = (t: number): { s: number; l: number } => {
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped <= 0.52) {
    const k = clamped / 0.52;
    return { s: k * 0.96, l: 1 - k * 0.5 };
  }
  const k = (clamped - 0.52) / 0.48;
  return { s: 0.96 - k * 0.16, l: 0.5 - k * 0.36 };
};

const slToRadius = (s: number, l: number): number => {
  if (l >= 0.5) {
    return Math.max(0, Math.min(0.52, ((1 - l) / 0.5) * 0.52));
  }
  return Math.max(0.52, Math.min(1, 0.52 + ((0.5 - l) / 0.36) * 0.48));
};

export function CircularColorPicker({
  value,
  onChange,
  size = 152,
}: CircularColorPickerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  const [thumb, setThumb] = useState<{ x: number; y: number }>(() => {
    const hsl = hexToHsl(value);
    if (!hsl) return { x: 0.5, y: 0.5 };
    const rad = slToRadius(hsl.s, hsl.l) * 0.47;
    const angle = (hsl.h * Math.PI) / 180;
    return { x: 0.5 + Math.cos(angle) * rad, y: 0.5 + Math.sin(angle) * rad };
  });

  // Render the full-spectrum circular color disc once per size
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxSize = Math.round(size * dpr);
    canvas.width = pxSize;
    canvas.height = pxSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(pxSize, pxSize);
    const data = img.data;
    const cx = pxSize / 2;
    const cy = pxSize / 2;
    const radius = pxSize / 2 - dpr;

    for (let y = 0; y < pxSize; y++) {
      for (let x = 0; x < pxSize; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > radius) continue;

        const normR = dist / radius;
        let angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (angleDeg < 0) angleDeg += 360;
        const { s, l } = radiusToSL(normR);

        const c = (1 - Math.abs(2 * l - 1)) * s;
        const xx = c * (1 - Math.abs(((angleDeg / 60) % 2) - 1));
        const m = l - c / 2;
        let r = 0;
        let g = 0;
        let b = 0;
        if (angleDeg < 60) {
          r = c; g = xx;
        } else if (angleDeg < 120) {
          r = xx; g = c;
        } else if (angleDeg < 180) {
          g = c; b = xx;
        } else if (angleDeg < 240) {
          g = xx; b = c;
        } else if (angleDeg < 300) {
          r = xx; b = c;
        } else {
          r = c; b = xx;
        }

        const idx = (y * pxSize + x) * 4;
        data[idx] = Math.round((r + m) * 255);
        data[idx + 1] = Math.round((g + m) * 255);
        data[idx + 2] = Math.round((b + m) * 255);
        // Subtle anti-aliasing at circle perimeter
        data[idx + 3] = dist > radius - dpr ? Math.max(0, Math.round(((radius - dist) / dpr) * 255)) : 255;
      }
    }

    ctx.putImageData(img, 0, 0);
  }, [size]);

  // Keep thumb synced when external value changes (e.g. tapping Auto or preset)
  useEffect(() => {
    if (draggingRef.current) return;
    const hsl = hexToHsl(value);
    if (!hsl) return;
    const rad = slToRadius(hsl.s, hsl.l) * 0.47;
    const angle = (hsl.h * Math.PI) / 180;
    setThumb({ x: 0.5 + Math.cos(angle) * rad, y: 0.5 + Math.sin(angle) * rad });
  }, [value]);

  const pickAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width / 2 - 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const rawDist = Math.hypot(dx, dy);
    const clampedDist = Math.min(maxR, rawDist);
    const angleRad = Math.atan2(dy, dx);
    let angleDeg = (angleRad * 180) / Math.PI;
    if (angleDeg < 0) angleDeg += 360;

    const normR = clampedDist / Math.max(1, maxR);
    const { s, l } = radiusToSL(normR);
    const hex = hslToHex(angleDeg, s, l);

    setThumb({
      x: 0.5 + (Math.cos(angleRad) * clampedDist) / rect.width,
      y: 0.5 + (Math.sin(angleRad) * clampedDist) / rect.height,
    });
    onChange(hex);
  };

  return (
    <div className="flex flex-col items-center gap-2 select-none">
      <div
        className="relative rounded-full shadow-inner ring-2 ring-black/10 dark:ring-white/15 touch-none cursor-crosshair shrink-0"
        style={{ width: size, height: size }}
        onPointerDown={(e) => {
          e.stopPropagation();
          draggingRef.current = true;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {}
          pickAt(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          e.stopPropagation();
          pickAt(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
      >
        <canvas
          ref={canvasRef}
          className="w-full h-full rounded-full block"
          aria-label="Circular color picker"
        />
        <span
          className="pointer-events-none absolute w-5 h-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] border-white shadow-[0_1px_5px_rgba(0,0,0,0.5)] ring-1 ring-black/30"
          style={{
            left: `${thumb.x * 100}%`,
            top: `${thumb.y * 100}%`,
            backgroundColor: value,
          }}
        />
      </div>
    </div>
  );
}

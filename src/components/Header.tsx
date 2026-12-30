import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Lock } from 'lucide-react';
import { ViewType } from './BottomNav';
import { triggerHaptic } from '../utils/haptics';
import ShieldHLogo from './ShieldHLogo';

const HOLD_DURATION_MS = 2000;
const RING_RADIUS = 19.5;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function Header({
  onQuickLock,
}: {
  onLogout?: () => void;
  onQuickLock?: () => void;
  setView?: (v: ViewType) => void;
}) {
  const [isHolding, setIsHolding] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);

  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const completedRef = useRef(false);
  const onQuickLockRef = useRef(onQuickLock);

  useEffect(() => {
    onQuickLockRef.current = onQuickLock;
  }, [onQuickLock]);

  const cancelHold = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setIsHolding(false);
    setHoldProgress(0);
  }, []);

  useEffect(() => {
    if (!isHolding) return;

    const handleGlobalEnd = () => {
      cancelHold();
    };

    window.addEventListener('pointerup', handleGlobalEnd);
    window.addEventListener('pointercancel', handleGlobalEnd);
    window.addEventListener('blur', handleGlobalEnd);
    return () => {
      window.removeEventListener('pointerup', handleGlobalEnd);
      window.removeEventListener('pointercancel', handleGlobalEnd);
      window.removeEventListener('blur', handleGlobalEnd);
    };
  }, [isHolding, cancelHold]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const startHold = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!onQuickLockRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    cancelHold();
    completedRef.current = false;
    startTimeRef.current = performance.now();
    setIsHolding(true);
    setHoldProgress(0);
    triggerHaptic('light');

    const tick = (now: number) => {
      const elapsed = now - startTimeRef.current;
      const progress = Math.min(1, elapsed / HOLD_DURATION_MS);
      setHoldProgress(progress);

      if (progress >= 1 && !completedRef.current) {
        completedRef.current = true;
        rafRef.current = null;
        setIsHolding(false);
        setHoldProgress(0);
        triggerHaptic('medium');
        onQuickLockRef.current?.();
        return;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  return (
    <header
      className="px-6 flex items-center justify-between bg-white shrink-0 relative z-[130] shadow-[0_4px_0_0_#000] pt-safe pl-safe pr-safe"
      style={{
        minHeight: 'calc(4rem + var(--safe-area-top))',
        paddingLeft: 'max(1.5rem, var(--safe-area-left))',
        paddingRight: 'max(1.5rem, var(--safe-area-right))',
      }}
    >
      <div className="text-xl text-zinc-900 select-none flex items-center tracking-tight gap-2.5">
        <div className="p-1 bg-black rounded-lg border border-zinc-700 shadow-sm flex items-center justify-center">
          <ShieldHLogo size={18} />
        </div>
        <span className="font-black tracking-tight text-zinc-900">Home Security</span>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {onQuickLock && (
          <div className="relative w-11 h-11 flex items-center justify-center">
            {isHolding && (
              <>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full bg-red-500/15 animate-pulse"
                />
                <svg
                  aria-hidden="true"
                  viewBox="0 0 44 44"
                  className="pointer-events-none absolute inset-0 w-11 h-11 -rotate-90"
                >
                  <circle
                    cx="22"
                    cy="22"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="rgba(220, 38, 38, 0.24)"
                    strokeWidth="3"
                  />
                  <circle
                    cx="22"
                    cy="22"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="#dc2626"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={RING_CIRCUMFERENCE * (1 - holdProgress)}
                  />
                </svg>
              </>
            )}
            <button
              type="button"
              onPointerDown={startHold}
              onPointerUp={cancelHold}
              onPointerLeave={cancelHold}
              onPointerCancel={cancelHold}
              onContextMenu={(e) => e.preventDefault()}
              title="Hold for 2s to lock"
              aria-label="Hold for 2 seconds to lock app"
              className={`relative z-10 w-9 h-9 rounded-full border flex justify-center items-center focus:outline-none transition-all select-none touch-none shadow-sm cursor-pointer ${
                isHolding
                  ? 'bg-red-50 text-red-600 border-red-600 scale-95'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border-black dark:border-zinc-500 hover:bg-black hover:text-white dark:hover:bg-zinc-100 dark:hover:text-zinc-900 hover:scale-105'
              }`}
            >
              <Lock size={15} strokeWidth={2.5} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

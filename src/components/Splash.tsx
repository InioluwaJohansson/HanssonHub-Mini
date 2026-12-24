import { useEffect } from 'react';
import { motion } from 'motion/react';
import ShieldHLogo from './ShieldHLogo';

export default function Splash({ onComplete }: { onComplete: () => void }) {
  useEffect(() => {
    const timer = setTimeout(() => {
      onComplete();
    }, 3000);
    return () => clearTimeout(timer);
  }, [onComplete]);

  return (
    <div className="flex h-full w-full flex-col items-center justify-center bg-black relative overflow-hidden select-none">
      {/* Subtle ambient glow behind brand mark */}
      <motion.div
        className="absolute w-64 h-64 rounded-full bg-white/10 blur-3xl pointer-events-none"
        animate={{
          scale: [0.85, 1.25, 0.95, 1.15, 0.9],
          opacity: [0.2, 0.65, 0.35, 0.6, 0.25],
        }}
        transition={{
          duration: 3,
          ease: 'easeInOut',
        }}
      />

      {/* Brand Title: [H Logo]ome Security (first H replaced with H-on-black logo) */}
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 8 }}
        animate={{
          opacity: [0.45, 1, 0.95, 1],
          scale: [0.94, 1.03, 1],
          y: 0,
        }}
        transition={{
          duration: 1.6,
          ease: 'easeOut',
        }}
        className="relative z-10 flex items-center justify-center px-6"
        aria-label="Home Security"
      >
        <div className="inline-flex items-center">
          <div
            className="w-12 h-12 rounded-xl bg-black border-2 border-white/80 flex items-center justify-center shadow-[0_0_24px_rgba(255,255,255,0.22)] shrink-0 mr-0.5"
            aria-hidden="true"
          >
            <ShieldHLogo size={36} />
          </div>
          <span className="text-[2.15rem] font-black tracking-tight text-white leading-none">
            ome Security
          </span>
        </div>
      </motion.div>
    </div>
  );
}

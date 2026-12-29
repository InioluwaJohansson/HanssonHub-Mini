import { Lock } from 'lucide-react';
import { ViewType } from './BottomNav';
import { triggerHaptic } from '../utils/haptics';
import ShieldHLogo from './ShieldHLogo';

export function Header({
  onQuickLock,
}: {
  onLogout?: () => void;
  onQuickLock?: () => void;
  setView?: (v: ViewType) => void;
}) {
  return (
    <header className="h-16 px-6 flex items-center justify-between bg-white shrink-0 relative z-[130] shadow-[0_4px_0_0_#000]">
      <div className="text-xl text-zinc-900 select-none flex items-center tracking-tight gap-2.5">
        <div className="p-1 bg-black rounded-lg border border-zinc-700 shadow-sm flex items-center justify-center">
          <ShieldHLogo size={18} />
        </div>
        <span className="font-black tracking-tight text-zinc-900">Home Security</span>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {onQuickLock && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              onQuickLock();
            }}
            title="Quick Lock"
            aria-label="Quick lock app"
            className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-black dark:border-zinc-500 flex justify-center items-center focus:outline-none transition-all hover:bg-black hover:text-white dark:hover:bg-zinc-100 dark:hover:text-zinc-900 hover:scale-105 active:scale-95 shadow-sm cursor-pointer"
          >
            <Lock size={15} strokeWidth={2.5} />
          </button>
        )}
      </div>
    </header>
  );
}

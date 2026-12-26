import { Lock } from 'lucide-react';
import { ViewType } from './BottomNav';
import { getUserDetails, getStoredAppNamesList } from '../utils/api';
import { triggerHaptic } from '../utils/haptics';
import ShieldHLogo from './ShieldHLogo';
import { AuthImage } from './AuthMedia';
import { FilePriority } from '../utils/fileLoader';

export function Header({
  setView,
  onQuickLock,
}: {
  onLogout?: () => void;
  onQuickLock?: () => void;
  setView: (v: ViewType) => void;
}) {
  const user = getUserDetails();
  const name = user?.fullName || user?.FullName || user?.userName || user?.UserName || 'User';
  const userId = user?.id || user?.Id;

  let image = user?.profileImageUrl || user?.ProfileImageUrl || user?.imageUrl || user?.ImageUrl;
  if (!image && userId) {
    const appNames = getStoredAppNamesList();
    if (appNames) {
      const possibleArrays = [
        appNames,
        appNames.personIdNames,
        appNames.PersonIdNames,
        appNames.personNamesId,
        appNames.PersonNamesId,
        appNames.result?.personIdNames,
        appNames.result?.PersonIdNames,
        appNames.result?.personNamesId,
        appNames.result?.PersonNamesId,
        appNames.Result?.personIdNames,
        appNames.Result?.PersonIdNames,
        appNames.Result?.personNamesId,
        appNames.Result?.PersonNamesId,
      ];
      const list = possibleArrays.find(arr => Array.isArray(arr));
      if (Array.isArray(list)) {
        const matchingPerson = list.find(ap => Number(ap.id || ap.Id) === Number(userId));
        if (matchingPerson) {
          image = matchingPerson.imageUrl || matchingPerson.ImageUrl;
        }
      }
    }
  }

  const initialsFallback = (
    <span className="font-extrabold text-sm uppercase self-center tracking-tighter">
      {name.charAt(0)}
    </span>
  );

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
            className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-black dark:border-zinc-500 flex justify-center items-center focus:outline-none transition-all hover:bg-black hover:text-white dark:hover:bg-zinc-100 dark:hover:text-zinc-900 hover:scale-105 active:scale-95 shadow-sm cursor-pointer"
          >
            <Lock size={15} strokeWidth={2.5} />
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setView('settings');
          }}
          title="Settings"
          aria-label="Open Settings"
          className="w-8 h-8 rounded-full bg-[#3b82f6] text-white overflow-hidden border border-black flex justify-center items-center focus:outline-none transition-all hover:bg-blue-600 hover:scale-105 active:scale-95 shadow-sm cursor-pointer"
        >
          {image ? (
            <AuthImage
              src={image}
              priority={FilePriority.NORMAL}
              alt="User profile"
              className="w-full h-full object-cover"
              fallback={initialsFallback}
            />
          ) : (
            initialsFallback
          )}
        </button>
      </div>
    </header>
  );
}

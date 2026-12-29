import { LayoutDashboard, Building2, MessageCircle, FileText } from 'lucide-react';
import { getUserDetails, getStoredAppNamesList } from '../utils/api';
import { triggerHaptic } from '../utils/haptics';
import { AuthImage } from './AuthMedia';
import { FilePriority } from '../utils/fileLoader';

export type ViewType =
  | 'dashboard'
  | 'facilities'
  | 'cameras'
  | 'doors'
  | 'actions'
  | 'externals'
  | 'utilities'
  | 'chats'
  | 'logs'
  | 'settings';

type NavItemProps = {
  icon: any;
  label: string;
  active: boolean;
  onClick: () => void;
  activeColorClass: string;
  activeBgClass: string;
};

function NavItem({
  icon: Icon,
  label,
  active,
  onClick,
  activeColorClass,
  activeBgClass,
}: NavItemProps) {
  return (
    <button
      type="button"
      onClick={() => {
        triggerHaptic('light');
        onClick();
      }}
      className={`flex flex-col items-center justify-center flex-1 min-w-[44px] min-h-[44px] h-full gap-0.5 transition-all duration-200 active:scale-95 cursor-pointer ${
        active
          ? activeColorClass
          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
      }`}
    >
      <div className={`p-1.5 rounded-full transition-colors ${active ? activeBgClass : ''}`}>
        <Icon size={18} strokeWidth={active ? 2.5 : 2} />
      </div>
      <span className="text-[8px] font-bold uppercase tracking-wider leading-none whitespace-nowrap">
        {label}
      </span>
    </button>
  );
}

export function BottomNav({
  currentView,
  setView,
}: {
  currentView: ViewType;
  setView: (v: ViewType) => void;
}) {
  const userDetails = getUserDetails();
  const userRole = String(
    userDetails?.RoleName ||
      userDetails?.roleName ||
      userDetails?.role ||
      userDetails?.Role ||
      ''
  );
  const canViewLogs =
    userRole.toLowerCase() === 'owner' || userRole.toLowerCase() === 'wife';

  const name =
    userDetails?.fullName ||
    userDetails?.FullName ||
    userDetails?.userName ||
    userDetails?.UserName ||
    'User';
  const userId = userDetails?.id || userDetails?.Id;

  let image =
    userDetails?.profileImageUrl ||
    userDetails?.ProfileImageUrl ||
    userDetails?.imageUrl ||
    userDetails?.ImageUrl;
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
      const list = possibleArrays.find((arr) => Array.isArray(arr));
      if (Array.isArray(list)) {
        const matchingPerson = list.find(
          (ap) => Number(ap.id || ap.Id) === Number(userId)
        );
        if (matchingPerson) {
          image = matchingPerson.imageUrl || matchingPerson.ImageUrl;
        }
      }
    }
  }

  const initialsFallback = (
    <span className="font-extrabold text-[11px] uppercase leading-none select-none">
      {name.charAt(0)}
    </span>
  );

  return (
    <div className="absolute bottom-4 left-4 right-4 z-[140] pointer-events-none flex justify-center pb-safe">
      <nav
        aria-label="Primary Navigation"
        className="pointer-events-auto w-full h-[60px] rounded-full bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-zinc-200/80 dark:border-zinc-700/70 shadow-[0_12px_32px_rgba(0,0,0,0.16)] px-3 py-1 flex items-center justify-around"
      >
        <NavItem
          icon={LayoutDashboard}
          label="Home"
          activeColorClass="text-blue-600 dark:text-blue-400"
          activeBgClass="bg-blue-500/15"
          active={currentView === 'dashboard'}
          onClick={() => setView('dashboard')}
        />
        <NavItem
          icon={Building2}
          label="Facilities"
          activeColorClass="text-purple-600 dark:text-purple-400"
          activeBgClass="bg-purple-500/15"
          active={currentView === 'facilities'}
          onClick={() => setView('facilities')}
        />
        <NavItem
          icon={MessageCircle}
          label="Chats"
          activeColorClass="text-emerald-600 dark:text-emerald-400"
          activeBgClass="bg-emerald-500/15"
          active={currentView === 'chats'}
          onClick={() => setView('chats')}
        />
        {canViewLogs && (
          <NavItem
            icon={FileText}
            label="Logs"
            activeColorClass="text-rose-600 dark:text-rose-400"
            activeBgClass="bg-rose-500/15"
            active={currentView === 'logs'}
            onClick={() => setView('logs')}
          />
        )}
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setView('settings');
          }}
          title="Profile & Settings"
          aria-label="Open Settings"
          className={`flex flex-col items-center justify-center flex-1 min-w-[44px] min-h-[44px] h-full gap-0.5 transition-all duration-200 active:scale-95 cursor-pointer ${
            currentView === 'settings'
              ? 'text-zinc-900 dark:text-white'
              : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
          }`}
        >
          <div
            className={`w-7 h-7 rounded-full bg-[#3b82f6] text-white overflow-hidden flex items-center justify-center transition-all ${
              currentView === 'settings'
                ? 'ring-2 ring-zinc-900 dark:ring-white ring-offset-1 ring-offset-white dark:ring-offset-zinc-900'
                : 'border border-black/25 dark:border-white/25'
            }`}
          >
            {image ? (
              <AuthImage
                src={image}
                priority={FilePriority.NORMAL}
                alt={name}
                className="w-full h-full object-cover"
                fallback={initialsFallback}
              />
            ) : (
              initialsFallback
            )}
          </div>
          <span className="text-[8px] font-bold uppercase tracking-wider leading-none whitespace-nowrap">
            Profile
          </span>
        </button>
      </nav>
    </div>
  );
}

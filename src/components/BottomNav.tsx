import { useState, useEffect } from 'react';
import { LayoutDashboard, Building2, MessageCircle, FileText } from 'lucide-react';
import { getUserDetails, getStoredAppNamesList } from '../utils/api';
import { getGlobalChatTheme, isColorLight } from '../utils/chatPreferences';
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
  activeHexColor?: string;
};

function NavItem({
  icon: Icon,
  label,
  active,
  onClick,
  activeColorClass,
  activeBgClass,
  activeHexColor,
}: NavItemProps) {
  const useCustomColor = Boolean(active && activeHexColor);

  return (
    <button
      type="button"
      onClick={() => {
        triggerHaptic('light');
        onClick();
      }}
      title={label}
      aria-label={label}
      style={useCustomColor ? { color: activeHexColor } : undefined}
      className={`flex items-center justify-center flex-1 min-w-[44px] min-h-[44px] h-full transition-all duration-200 active:scale-95 cursor-pointer ${
        active
          ? useCustomColor
            ? ''
            : activeColorClass
          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
      }`}
    >
      <div
        style={
          useCustomColor
            ? { backgroundColor: `color-mix(in srgb, ${activeHexColor} 16%, transparent)` }
            : undefined
        }
        className={`p-2 rounded-full transition-colors ${
          active && !useCustomColor ? activeBgClass : ''
        }`}
      >
        <Icon size={20} strokeWidth={active ? 2.5 : 2} />
      </div>
    </button>
  );
}

const resolveActiveChatNavColor = (): string => {
  try {
    const theme = getGlobalChatTheme();
    const candidate = (
      theme?.sentBubbleColor ||
      localStorage.getItem('chat_theme_color') ||
      '#00A884'
    ).trim();
    const isDark = document.documentElement.classList.contains('dark');
    // Keep pure white/near-white legible on light dock background
    if (!isDark && (candidate.toUpperCase() === '#FFFFFF' || candidate.toUpperCase() === '#F3F4F6')) {
      return '#00A884';
    }
    if (isDark && (candidate.toUpperCase() === '#111827' || candidate.toUpperCase() === '#27272A')) {
      return '#E4E4E7';
    }
    if (!isDark && isColorLight(candidate) && candidate.toUpperCase() === '#D9FDD3') {
      return '#16A34A';
    }
    return candidate || '#00A884';
  } catch {
    return '#00A884';
  }
};

export function BottomNav({
  currentView,
  setView,
}: {
  currentView: ViewType;
  setView: (v: ViewType) => void;
}) {
  const [chatThemeColor, setChatThemeColor] = useState<string>(() => resolveActiveChatNavColor());

  useEffect(() => {
    const syncColor = () => setChatThemeColor(resolveActiveChatNavColor());
    window.addEventListener('chat_theme_updated', syncColor);
    window.addEventListener('storage', syncColor);
    window.addEventListener('theme_sync_changed', syncColor);
    return () => {
      window.removeEventListener('chat_theme_updated', syncColor);
      window.removeEventListener('storage', syncColor);
      window.removeEventListener('theme_sync_changed', syncColor);
    };
  }, []);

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
    <div
      className="absolute left-4 right-4 z-[140] pointer-events-none flex justify-center"
      style={{
        bottom: 'calc(1rem + var(--safe-area-bottom))',
        left: 'max(1rem, var(--safe-area-left))',
        right: 'max(1rem, var(--safe-area-right))',
      }}
    >
      <nav
        aria-label="Primary Navigation"
        className="pointer-events-auto w-full h-[60px] rounded-full bg-white/50 dark:bg-zinc-900/50 backdrop-blur-2xl backdrop-saturate-150 border border-white/50 dark:border-white/15 ring-1 ring-black/5 dark:ring-white/5 shadow-[0_12px_32px_rgba(0,0,0,0.14)] px-3 py-1 flex items-center justify-around"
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
          activeHexColor={chatThemeColor}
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
          className="flex items-center justify-center flex-1 min-w-[44px] min-h-[44px] h-full transition-all duration-200 active:scale-95 cursor-pointer"
        >
          <div className="relative inline-flex items-center justify-center">
            <div
              className={`w-7 h-7 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border-2 border-black dark:border-white overflow-hidden flex items-center justify-center transition-transform ${
                currentView === 'settings' ? 'scale-105 shadow-sm' : ''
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
            <span
              aria-hidden="true"
              className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-red-600 pointer-events-none"
            />
          </div>
        </button>
      </nav>
    </div>
  );
}

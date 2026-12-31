import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ShieldCheck,
  ShieldAlert,
  FileText,
  LayoutDashboard,
  DoorClosed,
  Play,
  Pause,
  LoaderCircle,
  Radio,
  Gauge,
} from 'lucide-react';
import { useLogs } from '../context/LogsContext';
import { useData, parseActionSignalRPayload } from '../context/DataContext';
import { motion } from 'motion/react';
import { activateDeactivateAction, getAllActions } from '../utils/api';
import { formatRelativeTime } from '../utils/dateUtils';
import { triggerHaptic } from '../utils/haptics';
import { ViewType } from '../components/BottomNav';
import { AuthImage } from '../components/AuthMedia';
import { FilePriority } from '../utils/fileLoader';
import { isUtilityVisibleForRole, UtilityType, UtilityComponent } from '../utils/utilityHelpers';
import { filterViewableEntities } from '../utils/accessControl';

interface DashboardProps {
  key?: React.Key;
  onNavigate?: (view: ViewType) => void;
}

const CARD_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 24,
  mass: 0.7,
};

export default function Dashboard({ onNavigate }: DashboardProps) {
  const { logs, fetchLogs } = useLogs();
  const { doors, cameras, actions, externals, utilities, loading, setActions } = useData();
  const [togglingActionId, setTogglingActionId] = useState<number | null>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const [accessRevision, setAccessRevision] = useState(0);
  const carouselRef = useRef<HTMLDivElement>(null);
  const activeSlideRef = useRef(0);
  const isCarouselPausedRef = useRef(false);

  useEffect(() => {
    const onUpdated = () => setAccessRevision((r) => r + 1);
    window.addEventListener('app_names_updated', onUpdated);
    window.addEventListener('storage', onUpdated);
    return () => {
      window.removeEventListener('app_names_updated', onUpdated);
      window.removeEventListener('storage', onUpdated);
    };
  }, []);
  
  useEffect(() => {
    if (logs.length === 0) {
      fetchLogs();
    }
  }, [logs.length, fetchLogs]);

  const handleToggleAction = async (actionId: number) => {
    if (togglingActionId !== null) return;
    triggerHaptic('medium');
    setTogglingActionId(actionId);
    try {
      // 1. Dispatch toggle request to the backend. Do NOT blindly invert local state.
      const response = await activateDeactivateAction(actionId);
      
      // 2. Parse response from server if it returned the authoritative boolean state
      const parsed = parseActionSignalRPayload(response);
      if (parsed.actionId === actionId && parsed.isActive !== undefined) {
        setActions(prev => prev.map(act => {
          const id = Number(act.id ?? act.Id);
          if (id === actionId) {
            return {
              ...act,
              actionActive: parsed.isActive!,
              ActionActive: parsed.isActive!,
              isActive: parsed.isActive!,
              IsActive: parsed.isActive!
            };
          }
          return act;
        }));
      } else {
        // Synchronize with database to ensure frontend state matches backend reality exactly
        const refreshed = await getAllActions();
        const dataArray = refreshed?.data ?? refreshed?.Data ?? refreshed?.result ?? refreshed?.Result ?? (Array.isArray(refreshed) ? refreshed : []);
        if (Array.isArray(dataArray) && dataArray.length > 0) {
          setActions(dataArray);
        }
      }
      triggerHaptic('success');
    } catch (err) {
      triggerHaptic('warning');
      console.error("Failed to toggle action from dashboard", err);
    } finally {
      setTogglingActionId(null);
    }
  };

  const visibleDoors = useMemo(() => filterViewableEntities(doors), [doors, accessRevision]);
  const visibleCameras = useMemo(() => filterViewableEntities(cameras), [cameras, accessRevision]);
  const visibleExternals = useMemo(() => filterViewableEntities(externals), [externals, accessRevision]);

  // State checks
  const allDoorsLocked = visibleDoors.length > 0 && visibleDoors.every(d => d.isLocked);
  const unlockedDoorsCount = visibleDoors.filter(d => !d.isLocked).length;
  const activeActionsCount = actions.filter(a => a.actionActive ?? a.ActionActive ?? a.isActive ?? a.IsActive ?? false).length;
  const triggeredExternalsCount = visibleExternals.filter(e => e.isTriggered ?? e.IsTriggered).length;
  const activeExternalsCount = visibleExternals.filter(e => e.isActive ?? e.IsActive).length;
  const visibleUtilities = utilities.filter(u => !u.isDeleted && isUtilityVisibleForRole(u.utilityType));
  const activeUtilitiesCount = visibleUtilities.filter(u => u.isActive).length;
  const emergencyAlertsCount = visibleUtilities.filter(
    u =>
      u.utilityType === UtilityType.Emergency &&
      (u.isActive ||
        u.utilityComponent === UtilityComponent.EmergencyMild ||
        u.utilityComponent === UtilityComponent.EmergencySevere ||
        u.utilityComponent === UtilityComponent.EmergencyCritical)
  ).length;
  const recentLogs = logs.slice(0, 5);

  const carouselCards: {
    id: string;
    title: string;
    subtitle: string;
    badge: string;
    targetView: ViewType;
    icon: React.ComponentType<{ size?: number }>;
    cardClass: string;
    iconBoxClass: string;
    titleClass: string;
    subtitleClass: string;
    badgeClass: string;
  }[] = [
    {
      id: 'security',
      title: 'Security',
      subtitle: allDoorsLocked ? 'All Secure' : 'Attention Required',
      badge: allDoorsLocked ? 'Secured' : 'Doors Unlocked',
      targetView: 'facilities',
      icon: allDoorsLocked ? ShieldCheck : ShieldAlert,
      cardClass: allDoorsLocked
        ? 'border-zinc-800 dark:border-zinc-200 bg-emerald-50/70 dark:bg-emerald-950/30'
        : 'border-zinc-800 dark:border-zinc-200 bg-amber-50/70 dark:bg-amber-950/30',
      iconBoxClass: allDoorsLocked
        ? 'border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400'
        : 'border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400',
      titleClass: allDoorsLocked ? 'text-emerald-950 dark:text-emerald-100' : 'text-amber-950 dark:text-amber-100',
      subtitleClass: allDoorsLocked ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300',
      badgeClass: allDoorsLocked
        ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200'
        : 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200',
    },
    {
      id: 'cameras',
      title: 'Cameras',
      subtitle: `${visibleCameras.length} ${visibleCameras.length === 1 ? 'Camera' : 'Cameras'} Online`,
      badge: 'Live',
      targetView: 'cameras',
      icon: Camera,
      cardClass: 'border-zinc-800 dark:border-zinc-200 bg-indigo-50/70 dark:bg-indigo-950/30',
      iconBoxClass: 'border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400',
      titleClass: 'text-indigo-950 dark:text-indigo-100',
      subtitleClass: 'text-indigo-700 dark:text-indigo-300',
      badgeClass: 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200',
    },
    {
      id: 'doors',
      title: 'Doors',
      subtitle: `${visibleDoors.length} ${visibleDoors.length === 1 ? 'Door' : 'Doors'} Connected`,
      badge: `${unlockedDoorsCount} Unlocked`,
      targetView: 'doors',
      icon: DoorClosed,
      cardClass: 'border-zinc-800 dark:border-zinc-200 bg-purple-50/70 dark:bg-purple-950/30',
      iconBoxClass: 'border-purple-200 dark:border-purple-800 text-purple-600 dark:text-purple-400',
      titleClass: 'text-purple-950 dark:text-purple-100',
      subtitleClass: 'text-purple-700 dark:text-purple-300',
      badgeClass: 'bg-purple-100 dark:bg-purple-900/60 text-purple-800 dark:text-purple-200',
    },
    {
      id: 'actions',
      title: 'Actions',
      subtitle: `${actions.length} ${actions.length === 1 ? 'Action' : 'Actions'} Configured`,
      badge: `${activeActionsCount} Active`,
      targetView: 'actions',
      icon: Play,
      cardClass: 'border-zinc-800 dark:border-zinc-200 bg-blue-50/70 dark:bg-blue-950/30',
      iconBoxClass: 'border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400',
      titleClass: 'text-blue-950 dark:text-blue-100',
      subtitleClass: 'text-blue-700 dark:text-blue-300',
      badgeClass: 'bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200',
    },
    {
      id: 'externals',
      title: 'Externals',
      subtitle: `${visibleExternals.length} ${visibleExternals.length === 1 ? 'External' : 'Externals'} Monitored`,
      badge:
        triggeredExternalsCount > 0
          ? `${triggeredExternalsCount} Triggered`
          : activeExternalsCount > 0
          ? `${activeExternalsCount} Active`
          : 'Perimeter Armed',
      targetView: 'externals',
      icon: Radio,
      cardClass:
        triggeredExternalsCount > 0
          ? 'border-zinc-800 dark:border-zinc-200 bg-rose-50/70 dark:bg-rose-950/30 ring-1 ring-rose-500/30'
          : 'border-zinc-800 dark:border-zinc-200 bg-teal-50/70 dark:bg-teal-950/30',
      iconBoxClass:
        triggeredExternalsCount > 0
          ? 'border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400'
          : 'border-teal-200 dark:border-teal-800 text-teal-600 dark:text-teal-400',
      titleClass: triggeredExternalsCount > 0 ? 'text-rose-950 dark:text-rose-100' : 'text-teal-950 dark:text-teal-100',
      subtitleClass: triggeredExternalsCount > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-teal-700 dark:text-teal-300',
      badgeClass:
        triggeredExternalsCount > 0
          ? 'bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200 animate-pulse'
          : 'bg-teal-100 dark:bg-teal-900/60 text-teal-800 dark:text-teal-200',
    },
    {
      id: 'utilities',
      title: 'Utilities',
      subtitle: `${visibleUtilities.length} Emergency ${visibleUtilities.length === 1 ? 'Utility' : 'Utilities'}`,
      badge:
        emergencyAlertsCount > 0
          ? `${emergencyAlertsCount} Emergency`
          : `${activeUtilitiesCount}/${visibleUtilities.length} Active`,
      targetView: 'utilities',
      icon: Gauge,
      cardClass:
        emergencyAlertsCount > 0
          ? 'border-zinc-800 dark:border-zinc-200 bg-rose-50/70 dark:bg-rose-950/30 ring-1 ring-rose-500/30'
          : 'border-zinc-800 dark:border-zinc-200 bg-sky-50/70 dark:bg-sky-950/30',
      iconBoxClass:
        emergencyAlertsCount > 0
          ? 'border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400'
          : 'border-sky-200 dark:border-sky-800 text-sky-600 dark:text-sky-400',
      titleClass: emergencyAlertsCount > 0 ? 'text-rose-950 dark:text-rose-100' : 'text-sky-950 dark:text-sky-100',
      subtitleClass: emergencyAlertsCount > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-sky-700 dark:text-sky-300',
      badgeClass:
        emergencyAlertsCount > 0
          ? 'bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200 animate-pulse'
          : 'bg-sky-100 dark:bg-sky-900/60 text-sky-800 dark:text-sky-200',
    },
  ];

  const scrollToSlide = (index: number) => {
    const container = carouselRef.current;
    if (!container) return;
    const clamped = Math.max(0, Math.min(carouselCards.length - 1, index));
    const slideEl = container.children[clamped] as HTMLElement | undefined;
    if (slideEl) {
      container.scrollTo({
        left: slideEl.offsetLeft,
        behavior: 'smooth',
      });
    }
    activeSlideRef.current = clamped;
    setActiveSlide(clamped);
  };

  const handleCarouselScroll = () => {
    const container = carouselRef.current;
    if (!container || container.children.length === 0) return;
    const scrollLeft = container.scrollLeft;
    let closestIdx = 0;
    let minDist = Infinity;
    for (let i = 0; i < container.children.length; i++) {
      const child = container.children[i] as HTMLElement;
      const dist = Math.abs(child.offsetLeft - scrollLeft);
      if (dist < minDist) {
        minDist = dist;
        closestIdx = i;
      }
    }
    if (closestIdx !== activeSlideRef.current) {
      activeSlideRef.current = closestIdx;
      setActiveSlide(closestIdx);
    }
  };

  // Dynamically advance Facilities carousel cards automatically
  useEffect(() => {
    if (loading) return;
    const totalSlides = carouselCards.length;
    if (totalSlides <= 1) return;

    const timer = window.setInterval(() => {
      if (isCarouselPausedRef.current) return;
      const nextIdx = (activeSlideRef.current + 1) % totalSlides;
      scrollToSlide(nextIdx);
    }, 3500);

    return () => window.clearInterval(timer);
  }, [loading, carouselCards.length]);

  if (loading) {
    return (
      <div className="p-5 flex flex-col gap-3 min-h-[400px] justify-center items-center">
        <LoaderCircle size={36} className="animate-spin text-indigo-600" />
        <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest mt-2">Loading Dashboard Overview...</p>
      </div>
    );
  }

  return (
    <div className="px-5 pt-2.5 pb-24 flex flex-col gap-3">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="flex flex-col gap-1 mb-2">
        <h3 className="text-3xl font-black text-zinc-800 dark:text-zinc-100 flex items-center gap-2"><LayoutDashboard size={28} /> Dashboard</h3>
        <p className="text-xs text-zinc-500 font-medium tracking-wide">System overview and recent activity</p>
      </motion.div>
      
      {/* Overview Cards Carousel */}
      <div
        className="flex flex-col gap-2.5"
        onMouseEnter={() => { isCarouselPausedRef.current = true; }}
        onMouseLeave={() => { isCarouselPausedRef.current = false; }}
        onTouchStart={() => { isCarouselPausedRef.current = true; }}
        onTouchEnd={() => {
          window.setTimeout(() => {
            isCarouselPausedRef.current = false;
          }, 2500);
        }}
      >
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
            Facilities
          </span>
        </div>

        <div
          ref={carouselRef}
          onScroll={handleCarouselScroll}
          className="flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        >
          {carouselCards.map((card, idx) => {
            const Icon = card.icon;
            return (
              <motion.div
                key={card.id}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                whileHover={onNavigate ? { scale: 1.02 } : undefined}
                whileTap={onNavigate ? { scale: 0.965 } : undefined}
                transition={{
                  opacity: { duration: 0.28, delay: idx * 0.04 },
                  scale: CARD_SPRING,
                }}
                onClick={() => {
                  if (onNavigate) {
                    triggerHaptic('medium');
                    onNavigate(card.targetView);
                  }
                }}
                className={`w-[86%] shrink-0 snap-start border p-4 flex items-center justify-between rounded-2xl shadow-sm transition-shadow duration-200 will-change-transform ${
                  onNavigate ? 'cursor-pointer hover:shadow-md' : ''
                } ${card.cardClass}`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-12 h-12 bg-white dark:bg-zinc-900 shadow-sm flex items-center justify-center rounded-xl border shrink-0 ${card.iconBoxClass}`}
                  >
                    <Icon size={24} />
                  </div>
                  <div className="min-w-0">
                    <p className={`font-black tracking-tight text-sm truncate ${card.titleClass}`}>{card.title}</p>
                    <p className={`text-xs font-semibold tracking-tight mt-0.5 truncate ${card.subtitleClass}`}>
                      {card.subtitle}
                    </p>
                  </div>
                </div>
                <span
                  className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-md shrink-0 ml-2 ${card.badgeClass}`}
                >
                  {card.badge}
                </span>
              </motion.div>
            );
          })}
        </div>

        {/* Carousel Dot Indicators */}
        <div className="flex items-center justify-center gap-1.5 pt-0.5">
          {carouselCards.map((card, idx) => (
            <button
              key={card.id}
              type="button"
              onClick={() => scrollToSlide(idx)}
              aria-label={`Go to ${card.title} card`}
              className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                activeSlide === idx
                  ? 'w-5 bg-indigo-600 dark:bg-indigo-400'
                  : 'w-1.5 bg-zinc-300 dark:bg-zinc-700 hover:bg-zinc-400'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Quick Actions Component (hidden when the user has no actions) */}
      {actions.length > 0 && (
        <motion.div 
          initial={{ opacity: 0, y: 10 }} 
          animate={{ opacity: 1, y: 0 }} 
          transition={{ duration: 0.4, delay: 0.4 }} 
          className="mt-4 text-left"
        >
          <h3 className="text-xs font-bold text-indigo-900 uppercase tracking-widest mb-3 flex items-center gap-2">
             <Play size={14} /> Quick Actions
          </h3>
          
          <div className="grid grid-cols-2 gap-3">
            {actions.slice(0, 2).map((action, idx) => {
              const actId = action.id ?? action.Id;
              const name = action.actionName ?? action.ActionName ?? `Action #${actId}`;
              const isActive = action.actionActive ?? action.ActionActive ?? action.isActive ?? action.IsActive ?? false;
              const isToggling = togglingActionId === actId;
              
              return (
                <motion.div
                  key={actId ?? idx}
                  whileHover={{ scale: 1.025 }}
                  whileTap={{ scale: 0.965 }}
                  transition={CARD_SPRING}
                  className={`border border-zinc-800 dark:border-zinc-200 p-4 bg-white dark:bg-zinc-900 rounded-xl shadow-sm hover:shadow-md flex flex-col justify-between gap-3 relative overflow-hidden transition-shadow duration-200 will-change-transform ${
                    isActive
                      ? 'ring-1 ring-indigo-500/25'
                      : ''
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <p className="font-black text-zinc-800 dark:text-zinc-100 text-sm truncate">{name}</p>
                    <p className="text-[10px] text-zinc-500 dark:text-zinc-400 font-medium mt-1">
                      {action.actionDescription ?? action.ActionDescription ?? "Automation macro"}
                    </p>
                  </div>
                  
                  <div className="flex items-center justify-between gap-2 mt-2">
                    <span className={`text-[9px] font-bold uppercase px-2.5 py-1 rounded-full ${
                      isActive 
                        ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300' 
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                    }`}>
                      {isActive ? 'Active' : 'Inactive'}
                    </span>
                    
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.08 }}
                      whileTap={{ scale: 0.9 }}
                      transition={CARD_SPRING}
                      onClick={() => handleToggleAction(actId)}
                      disabled={isToggling}
                      className={`p-2 flex items-center justify-center rounded-xl border transition-colors cursor-pointer disabled:opacity-60 ${
                        isActive 
                          ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-100 dark:border-indigo-900/50 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/60' 
                          : 'bg-zinc-50 dark:bg-zinc-800/50 border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {isToggling ? (
                        <LoaderCircle size={18} className="animate-spin text-indigo-600 dark:text-indigo-400" />
                      ) : isActive ? (
                        <Pause size={18} fill="currentColor" />
                      ) : (
                        <Play size={18} fill="currentColor" />
                      )}
                    </motion.button>
                  </div>
                </motion.div>
              );
            })}
            
            {/* Fallback placeholder if only 1 action exists */}
            {actions.length < 2 && Array.from({ length: 2 - actions.length }).map((_, i) => (
              <motion.div
                key={`mock-${i}`}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.975 }}
                transition={CARD_SPRING}
                className="border border-dashed border-zinc-800 dark:border-zinc-200 p-3.5 bg-zinc-50/50 dark:bg-zinc-900/20 rounded-xl flex flex-col justify-center items-center gap-1.5 py-6 will-change-transform"
              >
                <Play size={18} className="text-zinc-300 dark:text-zinc-700" />
                <p className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-widest text-center">
                  Action Spot Available
                </p>
              </motion.div>
            ))}
          </div>
        </motion.div>
      )}

      {/* Recent Logs Section */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.5 }} className="mt-4 text-left">
        <h3 className="text-xs font-bold text-indigo-900 uppercase tracking-widest mb-3 flex items-center gap-2">
           <FileText size={14} /> Recent Logs
        </h3>
        
        {logs.length === 0 ? (
          <div className="flex justify-center items-center py-10 gap-1.5">
            <motion.div className="w-2 h-2 rounded-full bg-indigo-500" animate={{ y: [0, -6, 0] }} transition={{ duration: 0.6, repeat: Infinity, delay: 0 }} />
            <motion.div className="w-2 h-2 rounded-full bg-indigo-500" animate={{ y: [0, -6, 0] }} transition={{ duration: 0.6, repeat: Infinity, delay: 0.2 }} />
            <motion.div className="w-2 h-2 rounded-full bg-indigo-500" animate={{ y: [0, -6, 0] }} transition={{ duration: 0.6, repeat: Infinity, delay: 0.4 }} />
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {recentLogs.map((log, index) => (
              <div key={log.Id ?? (log as any).id ?? index} className="flex flex-col">
                <motion.div
                  whileHover={{ scale: 1.015 }}
                  whileTap={{ scale: 0.98 }}
                  transition={CARD_SPRING}
                  className="bg-white dark:bg-zinc-900 p-3 rounded-xl border border-zinc-800 dark:border-zinc-200 shadow-sm hover:shadow-md transition-shadow duration-200 relative will-change-transform"
                >
                  <div className="flex items-center gap-3 mb-2 pb-2 border-b border-zinc-100 dark:border-zinc-800">
                    {(() => {
                      const imageUrl = log.GetPersonDto?.GetPersonDetailsDto?.ImageUrl || (log as any).getPersonDto?.getPersonDetailsDto?.imageUrl;
                      const firstName = log.GetPersonDto?.GetPersonDetailsDto?.FirstName || (log as any).getPersonDto?.getPersonDetailsDto?.firstName || '?';
                      return imageUrl ? (
                        <AuthImage
                          src={imageUrl}
                          alt={firstName}
                          priority={FilePriority.LOW}
                          className="w-7 h-7 rounded-full border border-zinc-200 flex-shrink-0 object-cover"
                          fallback={
                            <div className="w-7 h-7 rounded-full border border-zinc-200 flex-shrink-0 bg-slate-200 flex items-center justify-center font-bold text-slate-600 text-[10px] uppercase">
                              {firstName.charAt(0)}
                            </div>
                          }
                        />
                      ) : (
                        <div className="w-7 h-7 rounded-full border border-zinc-200 flex-shrink-0 bg-slate-200 flex items-center justify-center font-bold text-slate-600 text-[10px] uppercase">
                          {firstName.charAt(0)}
                        </div>
                      );
                    })()}
                    <div className="flex-1 flex justify-between items-center">
                      <p className="font-bold text-zinc-900 dark:text-zinc-100 text-xs">{log.GetPersonDto?.GetPersonDetailsDto?.FirstName || (log as any).getPersonDto?.getPersonDetailsDto?.firstName} {log.GetPersonDto?.GetPersonDetailsDto?.LastName || (log as any).getPersonDto?.getPersonDetailsDto?.lastName}</p>
                      <p className="text-[9px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100 tracking-wider uppercase">{log.ActionType || (log as any).actionType}</p>
                    </div>
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-300 font-medium">{log.LogDetails || (log as any).logDetails}</p>
                  <div className="mt-2 flex justify-end">
                     <span className="text-[10px] font-bold text-zinc-400 lowercase tracking-widest block text-right">
                       {formatRelativeTime(log.TimeOfAction || (log as any).timeOfAction).toLowerCase()}
                     </span>
                  </div>
                </motion.div>
              </div>
            ))}
          </div>
        )}
      </motion.div>
    </div>
  );
}

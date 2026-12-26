import React, { useState, useEffect, useMemo } from 'react';
import {
  ChevronLeft,
  Search,
  RefreshCw,
  Zap,
  Droplets,
  Flame,
  Wind,
  Wifi,
  Sprout,
  Siren,
  Power,
  LoaderCircle,
  CheckCircle2,
  AlertTriangle,
  Activity,
  Clock,
  ShieldAlert,
  Gauge,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useData } from '../context/DataContext';
import {
  getAllUtilities,
  updateUtility,
  getStoredAppNamesList,
} from '../utils/api';
import { triggerHaptic } from '../utils/haptics';
import {
  UtilityData,
  UtilityType,
  UtilityComponent,
  isUtilityVisibleForRole,
  getUtilityTypeLabel,
  getUtilityComponentLabel,
  mapRawUtility,
  isSwimmingPoolComponent,
} from '../utils/utilityHelpers';

interface UtilitiesProps {
  key?: React.Key;
  onBack?: () => void;
}

const getTypeMeta = (type: UtilityType, component?: UtilityComponent | null, isActive?: boolean) => {
  switch (type) {
    case UtilityType.Emergency: {
      const isCritical = component === UtilityComponent.EmergencyCritical;
      const isSevere = component === UtilityComponent.EmergencySevere;
      const isMild = component === UtilityComponent.EmergencyMild;
      if (isCritical || isSevere) {
        return {
          icon: Siren,
          iconBg: 'bg-rose-100 dark:bg-rose-900/60 border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-300',
          badgeClass: 'bg-rose-600 text-white border-rose-500 animate-pulse',
          accentBorder: 'border-zinc-800 dark:border-zinc-200 bg-rose-50/40 dark:bg-rose-950/20 ring-2 ring-rose-500/40',
        };
      }
      if (isMild || isActive) {
        return {
          icon: ShieldAlert,
          iconBg: 'bg-amber-100 dark:bg-amber-900/50 border-amber-300 dark:border-amber-700 text-amber-600 dark:text-amber-300',
          badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-200 dark:border-amber-800',
          accentBorder: 'border-zinc-800 dark:border-zinc-200 bg-white dark:bg-zinc-900',
        };
      }
      return {
        icon: Siren,
        iconBg: 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-500 dark:text-rose-400',
        badgeClass: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700',
        accentBorder: 'border-zinc-800 dark:border-zinc-200 bg-white dark:bg-zinc-900',
      };
    }
    case UtilityType.Water:
      return {
        icon: Droplets,
        iconBg: 'bg-sky-50 dark:bg-sky-950/60 border-sky-200 dark:border-sky-800 text-sky-600 dark:text-sky-400',
        badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300 border-sky-200 dark:border-sky-800',
        accentBorder: 'border-zinc-800 dark:border-zinc-200 bg-white dark:bg-zinc-900',
      };
    case UtilityType.Gas:
      return {
        icon: Flame,
        iconBg: 'bg-orange-50 dark:bg-orange-950/60 border-orange-200 dark:border-orange-800 text-orange-600 dark:text-orange-400',
        badgeClass: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300 border-orange-200 dark:border-orange-800',
        accentBorder: 'border-zinc-800 dark:border-zinc-200 bg-white dark:bg-zinc-900',
      };
    case UtilityType.Irrigation:
      return {
        icon: Sprout,
        iconBg: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400',
        badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
        accentBorder: 'border-zinc-800 dark:border-zinc-200 bg-white dark:bg-zinc-900',
      };
    case UtilityType.Electricity:
      return {
        icon: Zap,
        iconBg: 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400',
        badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-200 dark:border-amber-800',
        accentBorder: 'border-zinc-800 dark:border-zinc-200 bg-white dark:bg-zinc-900',
      };
    case UtilityType.HVAC:
      return {
        icon: Wind,
        iconBg: 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400',
        badgeClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
        accentBorder: 'border-zinc-800 dark:border-zinc-200 bg-white dark:bg-zinc-900',
      };
    case UtilityType.Telecommunication:
      return {
        icon: Wifi,
        iconBg: 'bg-purple-50 dark:bg-purple-950/60 border-purple-200 dark:border-purple-800 text-purple-600 dark:text-purple-400',
        badgeClass: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 border-purple-200 dark:border-purple-800',
        accentBorder: 'border-zinc-800 dark:border-zinc-200 bg-white dark:bg-zinc-900',
      };
    default:
      return {
        icon: Gauge,
        iconBg: 'bg-zinc-100 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300',
        badgeClass: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700',
        accentBorder: 'border-zinc-800 dark:border-zinc-200 bg-white dark:bg-zinc-900',
      };
  }
};

const EMERGENCY_SEVERITY_OPTIONS: { value: UtilityComponent; label: string; short: string; activeClass: string }[] = [
  { value: UtilityComponent.EmergencyNone, label: 'None', short: 'None', activeClass: 'bg-emerald-600 text-white border-emerald-600' },
  { value: UtilityComponent.EmergencyMild, label: 'Mild', short: 'Mild', activeClass: 'bg-amber-500 text-white border-amber-500' },
  { value: UtilityComponent.EmergencySevere, label: 'Severe', short: 'Severe', activeClass: 'bg-orange-600 text-white border-orange-600' },
  { value: UtilityComponent.EmergencyCritical, label: 'Critical', short: 'Critical', activeClass: 'bg-rose-600 text-white border-rose-600' },
];

export default function Utilities({ onBack }: UtilitiesProps) {
  const { utilities, setUtilities, actions, loading, refreshData } = useData();

  const [searchQuery, setSearchQuery] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [toasts, setToasts] = useState<{ id: string; message: string; type: 'info' | 'success' | 'warn' }[]>([]);

  const [roleRevision, setRoleRevision] = useState(0);

  useEffect(() => {
    const onAppNamesUpdated = () => setRoleRevision(r => r + 1);
    window.addEventListener('app_names_updated', onAppNamesUpdated);
    window.addEventListener('storage', onAppNamesUpdated);
    return () => {
      window.removeEventListener('app_names_updated', onAppNamesUpdated);
      window.removeEventListener('storage', onAppNamesUpdated);
    };
  }, []);

  const addToast = (message: string, type: 'info' | 'success' | 'warn' = 'info') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3500);
  };

  // Fetch utilities cleanly on view mount if empty
  useEffect(() => {
    getAllUtilities()
      .then((res) => {
        const raw = res?.data ?? res?.Data ?? res?.result ?? res?.Result ?? (Array.isArray(res) ? res : []);
        if (Array.isArray(raw)) {
          setUtilities(raw.map((u: any, idx: number) => mapRawUtility(u, idx)).filter(u => !u.isDeleted));
        }
      })
      .catch((err) => console.warn('Failed to fetch utilities:', err));
  }, [setUtilities]);

  // Action choices from DataContext + AppNamesDetailList
  const availableActions = useMemo(() => {
    const map = new Map<number, string>();
    for (const act of actions) {
      const id = Number(act.id ?? act.Id);
      const name = act.actionName ?? act.ActionName ?? `Action #${id}`;
      if (id > 0) map.set(id, name);
    }
    try {
      const appNames = getStoredAppNamesList();
      const actionList = appNames?.actionIdNames || appNames?.ActionIdNames;
      if (Array.isArray(actionList)) {
        for (const a of actionList) {
          const id = Number(a.id ?? a.Id);
          const name = String(a.name ?? a.Name ?? `Action #${id}`);
          if (id > 0 && !map.has(id)) {
            map.set(id, name);
          }
        }
      }
    } catch {
      // ignore
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [actions, roleRevision]);

  const roleVisibleUtilities = useMemo(() => {
    return utilities.filter(
      u => !u.isDeleted && u.utilityType === UtilityType.Emergency && isUtilityVisibleForRole(u.utilityType)
    );
  }, [utilities, roleRevision]);

  const filteredUtilities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return roleVisibleUtilities.filter(u => {
      if (!q) return true;
      const name = (u.utilityName || '').toLowerCase();
      const typeLabel = getUtilityTypeLabel(u.utilityType).toLowerCase();
      const compLabel = getUtilityComponentLabel(u.utilityComponent).toLowerCase();
      return name.includes(q) || typeLabel.includes(q) || compLabel.includes(q);
    });
  }, [roleVisibleUtilities, searchQuery]);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    triggerHaptic('light');
    try {
      const res = await getAllUtilities();
      const raw = res?.data ?? res?.Data ?? res?.result ?? res?.Result ?? (Array.isArray(res) ? res : []);
      if (Array.isArray(raw)) {
        setUtilities(raw.map((u: any, idx: number) => mapRawUtility(u, idx)).filter(u => !u.isDeleted));
        addToast('Utilities synchronized', 'success');
      } else {
        await refreshData();
        addToast('Utilities synced', 'info');
      }
    } catch (err) {
      console.warn('Manual utilities refresh failed:', err);
      addToast('Failed to refresh utilities', 'warn');
    } finally {
      setIsRefreshing(false);
    }
  };

  const buildUpdateDto = (u: UtilityData, overrides?: Partial<UtilityData>) => {
    const merged = { ...u, ...overrides };
    return {
      id: Number(merged.id),
      utilityName: merged.utilityName,
      utilityId: merged.utilityId || '',
      utilityType: Number(merged.utilityType),
      utilityComponent: merged.utilityComponent !== null && merged.utilityComponent !== undefined ? Number(merged.utilityComponent) : null,
      isActive: Boolean(merged.isActive),
      timeOut: merged.timeOut ?? null,
      currentLevel: merged.currentLevel ?? null,
      voltageLevel: merged.voltageLevel ?? null,
      powerConsumption: merged.powerConsumption ?? null,
      powerConsumptionToday: merged.powerConsumptionToday ?? null,
      actionIds: merged.actionIds ?? [],
      currentWaterLevel: merged.currentWaterLevel ?? null,
      maxWaterLevel: merged.maxWaterLevel ?? null,
      minWaterLevel: merged.minWaterLevel ?? null,
    };
  };

  const handleToggleActive = async (u: UtilityData) => {
    if (togglingId === u.id) return;
    const nextActive = !u.isActive;
    triggerHaptic(nextActive ? 'action' : 'medium');
    setTogglingId(u.id);

    setUtilities(prev => prev.map(item => (item.id === u.id ? { ...item, isActive: nextActive } : item)));

    try {
      const res = await updateUtility(buildUpdateDto(u, { isActive: nextActive }));
      const updatedRaw = res?.data ?? res?.Data;
      if (updatedRaw && typeof updatedRaw === 'object') {
        const mapped = mapRawUtility(updatedRaw);
        setUtilities(prev => prev.map(item => (item.id === u.id ? mapped : item)));
      }
      triggerHaptic('success');
      addToast(`${u.utilityName} ${nextActive ? 'activated' : 'deactivated'}`, 'success');
    } catch (err) {
      console.warn('Failed to toggle utility:', err);
      setUtilities(prev => prev.map(item => (item.id === u.id ? { ...item, isActive: u.isActive } : item)));
      triggerHaptic('warning');
      addToast(`Failed to update ${u.utilityName}`, 'warn');
    } finally {
      setTogglingId(null);
    }
  };

  const handleEmergencySeverityChange = async (u: UtilityData, severity: UtilityComponent) => {
    if (togglingId === u.id || u.utilityComponent === severity) return;
    triggerHaptic(severity === UtilityComponent.EmergencyCritical || severity === UtilityComponent.EmergencySevere ? 'heavy' : 'medium');
    setTogglingId(u.id);
    const shouldActivate = severity !== UtilityComponent.EmergencyNone ? true : u.isActive;

    setUtilities(prev =>
      prev.map(item =>
        item.id === u.id ? { ...item, utilityComponent: severity, isActive: shouldActivate } : item
      )
    );

    try {
      const res = await updateUtility(buildUpdateDto(u, { utilityComponent: severity, isActive: shouldActivate }));
      const updatedRaw = res?.data ?? res?.Data;
      if (updatedRaw && typeof updatedRaw === 'object') {
        const mapped = mapRawUtility(updatedRaw);
        setUtilities(prev => prev.map(item => (item.id === u.id ? mapped : item)));
      }
      addToast(`${u.utilityName} set to ${getUtilityComponentLabel(severity)}`, 'success');
    } catch (err) {
      console.warn('Failed to update emergency severity:', err);
      setUtilities(prev =>
        prev.map(item =>
          item.id === u.id ? { ...item, utilityComponent: u.utilityComponent, isActive: u.isActive } : item
        )
      );
      addToast('Failed to update severity', 'warn');
    } finally {
      setTogglingId(null);
    }
  };

  if (loading && utilities.length === 0) {
    return (
      <div className="p-5 flex flex-col gap-3 min-h-[400px] justify-center items-center">
        <LoaderCircle size={36} className="animate-spin text-sky-500" />
        <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest mt-2">Loading Utilities...</p>
      </div>
    );
  }

  return (
    <div className="px-5 pt-2.5 flex flex-col gap-3.5 h-full overflow-y-auto relative pb-24">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 mb-1">
        <div className="flex flex-col">
          <h3 className="text-2xl font-black text-zinc-900 dark:text-white flex items-center gap-2">
            <Gauge size={26} className="text-sky-600 dark:text-sky-400" /> Utilities
          </h3>
          <p className="text-xs text-zinc-500 font-medium tracking-wide">
            Emergency utilities, severity levels, and linked response actions
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {onBack && (
            <button
              onClick={() => {
                triggerHaptic('light');
                onBack();
              }}
              className="p-2.5 rounded-full hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-400 transition-colors"
              aria-label="Go Back"
              title="Go Back"
            >
              <ChevronLeft size={22} />
            </button>
          )}
        </div>
      </div>

      {/* Floating Toasts */}
      <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 w-full max-w-[340px] px-4 pointer-events-none">
        <AnimatePresence>
          {toasts.map(toast => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.95 }}
              className={`p-3.5 rounded-xl shadow-lg border text-xs font-bold flex items-center gap-2.5 backdrop-blur-md pointer-events-auto ${
                toast.type === 'success'
                  ? 'bg-emerald-600 text-white border-emerald-500'
                  : toast.type === 'warn'
                  ? 'bg-rose-600 text-white border-rose-500'
                  : 'bg-zinc-900 text-white border-zinc-800'
              }`}
            >
              {toast.type === 'success' ? (
                <CheckCircle2 size={16} className="shrink-0 text-white" />
              ) : toast.type === 'warn' ? (
                <AlertTriangle size={16} className="shrink-0 text-white" />
              ) : (
                <Activity size={16} className="shrink-0 text-sky-400" />
              )}
              <span className="flex-1">{toast.message}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Search & Refresh */}
      <div className="flex flex-col gap-2.5 mb-1 shrink-0">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-0 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              autoComplete="off"
              placeholder="Search emergency utilities by name or severity..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-transparent border-b-2 border-zinc-200 dark:border-zinc-700 focus:border-sky-500 dark:focus:border-sky-400 rounded-none py-2 pl-6 pr-0 text-sm focus:outline-none transition-colors text-zinc-900 dark:text-white"
            />
          </div>
          <button
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 active:scale-95 transition-all shrink-0"
            title="Refresh Utilities"
          >
            <RefreshCw size={16} className={isRefreshing ? 'animate-spin text-sky-500' : ''} />
          </button>
        </div>
      </div>

      {/* Utilities List */}
      <div className="flex flex-col gap-3 mt-1">
        {filteredUtilities.length > 0 ? (
          filteredUtilities.map((u) => {
            const meta = getTypeMeta(u.utilityType, u.utilityComponent, u.isActive);
            const TypeIcon = meta.icon;
            const isToggling = togglingId === u.id;
            const compLabel = u.utilityComponent !== null && u.utilityComponent !== undefined
              ? getUtilityComponentLabel(u.utilityComponent)
              : null;

            const isWaterType = u.utilityType === UtilityType.Water;
            const isSwimmingPool = isSwimmingPoolComponent(u.utilityComponent, u.utilityComponentName);
            const hasWaterTelemetry =
              isWaterType &&
              !isSwimmingPool &&
              (u.currentWaterLevel !== null && u.currentWaterLevel !== undefined ||
                u.maxWaterLevel !== null && u.maxWaterLevel !== undefined ||
                u.minWaterLevel !== null && u.minWaterLevel !== undefined);

            const maxW = u.maxWaterLevel ?? 100;
            const minW = u.minWaterLevel ?? 0;
            const currW = u.currentWaterLevel ?? 0;
            const waterPct = maxW > 0 ? Math.max(0, Math.min(100, Math.round((currW / maxW) * 100))) : 0;
            const isLowWater =
              u.currentWaterLevel !== null &&
              u.currentWaterLevel !== undefined &&
              u.minWaterLevel !== null &&
              u.minWaterLevel !== undefined &&
              u.currentWaterLevel <= u.minWaterLevel;

            const isElectricOrHvac = u.utilityType === UtilityType.Electricity || u.utilityType === UtilityType.HVAC;
            const isEmergency = u.utilityType === UtilityType.Emergency;

            return (
              <motion.div
                key={u.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`border p-4 rounded-2xl shadow-sm hover:shadow-md transition-all flex flex-col gap-3 ${meta.accentBorder}`}
              >
                {/* Top Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className={`p-2.5 rounded-xl border shrink-0 ${meta.iconBg}`}>
                      <TypeIcon size={20} />
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-black text-zinc-900 dark:text-white text-base truncate">
                        {u.utilityName}
                      </h4>
                      <div className="flex items-center gap-1.5 flex-wrap mt-1">
                        <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${meta.badgeClass}`}>
                          {getUtilityTypeLabel(u.utilityType)}
                        </span>
                        {compLabel && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
                            {compLabel}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Water Level Telemetry (Water Only) */}
                {hasWaterTelemetry && (
                  <div className="bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-900/50 rounded-xl p-3 flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                        <Droplets size={14} className="text-sky-500" />
                        Water Level
                        {isLowWater && (
                          <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-rose-600 text-white animate-pulse">
                            Low
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-sky-700 dark:text-sky-300">
                        {u.currentWaterLevel ?? 0} / {u.maxWaterLevel ?? 100} ({waterPct}%)
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-sky-200/70 dark:bg-zinc-800 rounded-full overflow-hidden relative">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isLowWater ? 'bg-rose-500' : 'bg-sky-500'
                        }`}
                        style={{ width: `${waterPct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                      <span>Min Threshold: {minW}</span>
                      <span>Max Capacity: {maxW}</span>
                    </div>
                  </div>
                )}

                {/* Electricity & HVAC Telemetry Grid */}
                {isElectricOrHvac && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200/80 dark:border-zinc-700/60 rounded-xl p-2.5 flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase text-zinc-400">Voltage</span>
                      <span className="text-xs font-black font-mono text-zinc-800 dark:text-zinc-100">
                        {u.voltageLevel !== null && u.voltageLevel !== undefined ? `${u.voltageLevel} V` : '--'}
                      </span>
                    </div>
                    <div className="bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200/80 dark:border-zinc-700/60 rounded-xl p-2.5 flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase text-zinc-400">Current</span>
                      <span className="text-xs font-black font-mono text-zinc-800 dark:text-zinc-100">
                        {u.currentLevel !== null && u.currentLevel !== undefined ? `${u.currentLevel} A` : '--'}
                      </span>
                    </div>
                    <div className="bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200/80 dark:border-zinc-700/60 rounded-xl p-2.5 flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase text-zinc-400">Power</span>
                      <span className="text-xs font-black font-mono text-zinc-800 dark:text-zinc-100">
                        {u.powerConsumption !== null && u.powerConsumption !== undefined ? `${u.powerConsumption} W` : '--'}
                      </span>
                    </div>
                    <div className="bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200/80 dark:border-zinc-700/60 rounded-xl p-2.5 flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase text-zinc-400">Today</span>
                      <span className="text-xs font-black font-mono text-zinc-800 dark:text-zinc-100">
                        {u.powerConsumptionToday !== null && u.powerConsumptionToday !== undefined ? `${u.powerConsumptionToday} kWh` : '--'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Emergency Component Quick Controls & Linked Actions */}
                {isEmergency && (
                  <div className="bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/80 dark:border-zinc-700/60 rounded-xl p-3 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        Emergency Severity Level
                      </span>
                      {u.actionIds && u.actionIds.length > 0 && (
                        <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/50 px-2 py-0.5 rounded border border-indigo-200/60 dark:border-indigo-800/60">
                          {u.actionIds.length} Linked {u.actionIds.length === 1 ? 'Action' : 'Actions'}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {EMERGENCY_SEVERITY_OPTIONS.map((sev) => {
                        const isSelected = u.utilityComponent === sev.value;
                        return (
                          <button
                            key={sev.value}
                            disabled={isToggling}
                            onClick={() => handleEmergencySeverityChange(u, sev.value)}
                            className={`py-1.5 px-1 rounded-lg text-[10px] font-black uppercase tracking-wide border transition-all active:scale-95 ${
                              isSelected
                                ? sev.activeClass + ' shadow-sm'
                                : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                            }`}
                          >
                            {sev.short}
                          </button>
                        );
                      })}
                    </div>
                    {u.actionIds && u.actionIds.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {u.actionIds.map((actId) => {
                          const found = availableActions.find(a => a.id === actId);
                          return (
                            <span
                              key={actId}
                              className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700"
                            >
                              {found ? found.name : `Action #${actId}`}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Bottom Footer: TimeOut & Active State Toggle */}
                <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400 font-semibold">
                    <span className="flex items-center gap-1">
                      <Activity size={13} className={u.isActive ? 'text-emerald-500' : 'text-zinc-400'} />
                      {u.isActive ? 'Operational' : 'Standby'}
                    </span>
                    {u.timeOut !== null && u.timeOut !== undefined && u.timeOut > 0 && (
                      <span className="flex items-center gap-1 text-zinc-400">
                        <Clock size={12} />
                        {u.timeOut} min timeout
                      </span>
                    )}
                  </div>

                  <button
                    onClick={() => handleToggleActive(u)}
                    disabled={isToggling}
                    className={`px-3.5 py-1.5 rounded-xl font-black text-xs flex items-center gap-1.5 active:scale-95 transition-all shadow-sm ${
                      u.isActive
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : 'bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {isToggling ? (
                      <LoaderCircle size={14} className="animate-spin" />
                    ) : (
                      <Power size={14} className={u.isActive ? 'text-white' : 'text-zinc-400'} />
                    )}
                    <span>{u.isActive ? 'Active' : 'Inactive'}</span>
                  </button>
                </div>
              </motion.div>
            );
          })
        ) : (
          <div className="flex flex-col items-center justify-center py-16 bg-zinc-50 dark:bg-zinc-800/40 rounded-3xl border border-dashed border-zinc-800 dark:border-zinc-200 gap-3">
            <Siren size={40} className="text-zinc-300 dark:text-zinc-600" />
            <p className="text-sm font-bold text-zinc-900 dark:text-white">No emergency utilities found</p>
            <p className="text-xs text-zinc-400 text-center px-6">
              {roleVisibleUtilities.length === 0
                ? 'No emergency utilities are currently registered.'
                : 'Try adjusting your search query.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

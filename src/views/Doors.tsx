import React, { useState, useEffect, useMemo } from 'react';
import { DoorOpen, DoorClosed, Lock, Unlock, Search, LoaderCircle, ChevronLeft, Layers, MapPin, Eye } from 'lucide-react';
import { lockDoor, unlockDoor } from '../utils/api';
import { useData } from '../context/DataContext';
import { triggerHaptic } from '../utils/haptics';
import { triggerAppNotification } from '../utils/notifications';
import { filterViewableEntities, canControlEntity, getAccessLevelLabel } from '../utils/accessControl';

interface DoorsProps {
  key?: React.Key;
  onBack?: () => void;
}

export default function Doors({ onBack }: DoorsProps) {
  const { doors, loading } = useData();
  const [searchQuery, setSearchQuery] = useState('');
  const [accessRevision, setAccessRevision] = useState(0);

  useEffect(() => {
    const onUpdated = () => setAccessRevision((r) => r + 1);
    window.addEventListener('app_names_updated', onUpdated);
    window.addEventListener('storage', onUpdated);
    return () => {
      window.removeEventListener('app_names_updated', onUpdated);
      window.removeEventListener('storage', onUpdated);
    };
  }, []);

  const visibleDoors = useMemo(
    () => filterViewableEntities(doors),
    [doors, accessRevision]
  );

  const filteredDoors = useMemo(
    () =>
      visibleDoors.filter((door) =>
        door.name?.toLowerCase().includes(searchQuery.toLowerCase())
      ),
    [visibleDoors, searchQuery]
  );

  const toggleLock = async (door: any) => {
    if (!canControlEntity(door)) {
      triggerHaptic('warning');
      return;
    }
    try {
      triggerHaptic(door.isLocked ? 'unlock' : 'lock');
      triggerAppNotification({
        title: door.name || `Door #${door.id}`,
        message: door.isLocked ? 'Door Unlocked' : 'Door Secured & Locked',
        type: 'door',
        status: door.isLocked ? 'unlocked' : 'locked',
        badge: 'Door'
      });
      // Lock & Unlock call PUT /Door/LockDoor?id={id}
      await lockDoor(door.id);
      triggerHaptic('success');
    } catch (err) {
      triggerHaptic('warning');
      console.error("Failed to toggle lock for door", door.id, err);
    }
  };

  const toggleOpen = async (door: any) => {
    if (!canControlEntity(door)) {
      triggerHaptic('warning');
      return;
    }
    try {
      triggerHaptic(door.isOpen ? 'lock' : 'unlock');
      triggerAppNotification({
        title: door.name || `Door #${door.id}`,
        message: door.isOpen ? 'Door Closed' : 'Door Opened',
        type: 'door',
        status: door.isOpen ? 'closed' : 'open',
        badge: 'Door'
      });
      // Open & Close call PUT /Door/UnlockDoor?id={id}
      await unlockDoor(door.id);
      triggerHaptic('success');
    } catch (err) {
      triggerHaptic('warning');
      console.error("Failed to toggle open/close for door", door.id, err);
    }
  };

  if (loading) {
    return (
      <div className="p-5 flex flex-col gap-3 min-h-[400px] justify-center items-center">
        <LoaderCircle size={36} className="animate-spin text-amber-500" />
        <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest mt-2">Loading Doors...</p>
      </div>
    );
  }

  return (
    <div className="px-5 pt-2.5 pb-5 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 mb-2">
        <div className="flex flex-col">
          <h3 className="text-2xl font-black text-zinc-900 dark:text-white flex items-center gap-2">
            <DoorClosed size={26} className="text-amber-500" /> Doors
          </h3>
          <p className="text-xs text-zinc-500 font-medium tracking-wide">Manage secure access points</p>
        </div>
        {onBack && (
          <button
            onClick={() => {
              triggerHaptic('light');
              onBack();
            }}
            className="p-3 rounded-full hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-400 transition-colors"
            aria-label="Go Back"
            title="Go Back"
          >
            <ChevronLeft size={24} />
          </button>
        )}
      </div>
      
      <div className="relative mb-2">
        <Search size={16} className="absolute left-0 top-1/2 -translate-y-1/2 text-zinc-400" />
        <input 
          type="text" 
          autoComplete="off"
          placeholder="Search doors by name..." 
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full bg-transparent border-b-2 border-zinc-200 dark:border-zinc-700 focus:border-black dark:focus:border-white rounded-none py-2 pl-6 pr-0 text-sm focus:outline-none transition-colors text-zinc-900 dark:text-white"
        />
      </div>

      <div className="flex flex-col gap-4">
        {filteredDoors.length > 0 ? (
          filteredDoors.map(door => {
            const canControl = canControlEntity(door);
            const minAccessLabel = getAccessLevelLabel(door.minimumAccessLevel);
            return (
              <div key={door.id} className="border border-zinc-800 dark:border-zinc-200 p-5 flex flex-col gap-4 bg-white dark:bg-zinc-900 rounded-2xl shadow-sm hover:shadow-md transition-shadow relative overflow-hidden">
                <div className="flex justify-between items-center gap-3">
                  <div className="min-w-0">
                    <p className="font-black text-zinc-900 dark:text-white text-base truncate">{door.name}</p>
                    <p className="text-xs text-zinc-400 font-bold tracking-tight mt-0.5">
                      Type: {door.type || `Type ${door.doorTypeId ?? door.doorType ?? '3'}`}
                    </p>
                    {(door.sectionName || door.roomName) && (
                      <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 font-semibold mt-1 flex-wrap">
                        {door.sectionName && (
                          <span className="flex items-center gap-1">
                            <Layers size={11} className="text-zinc-400" /> {door.sectionName}
                          </span>
                        )}
                        {door.roomName && (
                          <span className="flex items-center gap-1">
                            <MapPin size={11} className="text-zinc-400" /> {door.roomName}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="flex items-center gap-1.5 flex-wrap mt-2.5">
                      <span className={`text-[10px] font-bold uppercase tracking-widest inline-block px-2 py-1 rounded-md ${
                        door.isLocked 
                          ? 'bg-amber-100 text-amber-700 border border-amber-200' 
                          : door.isOpen 
                          ? 'bg-emerald-100 text-emerald-700 border border-emerald-200' 
                          : 'bg-zinc-100 text-zinc-700 border border-zinc-200'
                      }`}>
                        {door.isLocked ? 'Locked' : door.isOpen ? 'Open' : 'Closed'}
                      </span>
                      {minAccessLabel && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
                          {minAccessLabel}
                        </span>
                      )}
                      {!canControl && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700 inline-flex items-center gap-1">
                          <Eye size={10} /> View Only
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <button 
                      onClick={() => toggleLock(door)}
                      disabled={!canControl}
                      className={`p-1.5 flex items-center justify-center transition-all duration-200 rounded-lg ${
                        !canControl
                          ? 'text-zinc-300 dark:text-zinc-700 cursor-not-allowed opacity-40'
                          : 'hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-800 active:scale-95'
                      }`}
                      title={!canControl ? "View only (room assigned)" : door.isLocked ? "Unlock Door" : "Lock Door"}
                    >
                      {door.isLocked ? <Unlock size={18} className={!canControl ? 'text-zinc-400 opacity-50' : 'text-zinc-400'} /> : <Lock size={18} className={!canControl ? 'text-zinc-400 opacity-50' : 'text-red-500'} />}
                    </button>

                    <button 
                      onClick={() => toggleOpen(door)}
                      disabled={!canControl || door.isLocked}
                      className={`p-1.5 flex items-center justify-center transition-all duration-200 rounded-lg ${
                        !canControl || door.isLocked 
                          ? 'text-zinc-200 dark:text-zinc-700 cursor-not-allowed opacity-40' 
                          : 'text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95'
                      }`}
                      title={!canControl ? "View only (room assigned)" : door.isOpen ? "Close Door" : "Open Door"}
                    >
                      {door.isOpen ? <DoorOpen size={18} className={!canControl ? 'text-zinc-400 opacity-50' : 'text-emerald-500'} /> : <DoorClosed size={18} className="text-zinc-400" />}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="flex flex-col items-center justify-center py-20 bg-zinc-50 dark:bg-zinc-900 rounded-3xl border border-dashed border-zinc-800 dark:border-zinc-200 gap-4">
             <div className="p-4 bg-white dark:bg-zinc-800 rounded-full shadow-sm border border-zinc-100 dark:border-zinc-700">
                <DoorClosed size={48} className="text-zinc-300 dark:text-zinc-500" />
             </div>
             <div className="text-center">
                <p className="text-zinc-900 dark:text-white font-bold">No doors to view yet</p>
                <p className="text-zinc-500 text-xs mt-1">There are no accessible door sensors registered.</p>
             </div>
          </div>
        )}
      </div>
    </div>
  );
}

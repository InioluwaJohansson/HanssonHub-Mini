import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { getAllDoorsByDoorType, getAllCameras, getAllActions, getAllExternals, getAllUtilities, getBaseUrl, getCameraHlsUrl } from '../utils/api';
import { homeSecurityHubConnection } from '../utils/signalr';
import { saveData, getAllData, STORES } from '../utils/db';
import { triggerAppNotification } from '../utils/notifications';
import {
  UtilityData,
  UtilityType,
  UtilityComponent,
  normalizeUtilityType,
  normalizeUtilityComponent,
  isUtilityVisibleForRole,
  getUtilityComponentLabel,
  mapRawUtility,
} from '../utils/utilityHelpers';

import {
  AccessLevel,
  canViewEntity,
  filterViewableEntities,
} from '../utils/accessControl';

export interface RefreshDataResult {
  hasRequiredData: boolean;
  needsTokenRefresh: boolean;
  unauthorized: boolean;
}

export interface DoorData {
  id: string;
  doorId?: string;
  name: string;
  doorName?: string;
  isLocked: boolean;
  isOpen: boolean;
  doorType?: any;
  doorTypeId?: any;
  type?: string;
  minimumAccessLevel?: AccessLevel | number | string | null;
  openedBy?: number;
  lockedBy?: number;
  unlockedBy?: number;
  roomId?: number | null;
  roomName?: string | null;
  roomPersonId?: number | null;
  sectionId?: number | null;
  sectionName?: string | null;
  personId?: number | null;
}

export interface CameraData {
  id: string;
  name: string;
  imgUrl: string;
  streamUrl?: string;
  cameraId?: string;
  ipAddress?: string;
  username?: string | null;
  streamPath?: string;
  port?: number;
  recordings?: any[];
  minimumAccessLevel?: AccessLevel | number | string | null;
  roomId?: number | null;
  roomName?: string | null;
  roomPersonId?: number | null;
  sectionId?: number | null;
  sectionName?: string | null;
  personId?: number | null;
}

export interface Step {
  id?: number;
  Id?: number;
  stepId?: string;
  StepId?: string;
  stepName?: string;
  StepName?: string;
  stepDescription?: string;
  StepDescription?: string;
  stepActive?: boolean;
  StepActive?: boolean;
}

export interface ActionData {
  id: number;
  Id?: number;
  actionId?: string;
  ActionId?: string;
  actionName?: string;
  ActionName?: string;
  actionDescription?: string;
  ActionDescription?: string;
  actionActive?: boolean;
  ActionActive?: boolean;
  isActive?: boolean;
  IsActive?: boolean;
  getActionStepDtos?: Step[];
  GetActionStepDtos?: Step[];
}

export function parseActionSignalRPayload(...args: any[]): {
  actionId: number | null;
  isActive?: boolean;
  actionName?: string;
  actionDescription?: string;
  raw?: any;
} {
  if (!args || args.length === 0) {
    return { actionId: null };
  }

  let actionId: number | null = null;
  let isActive: boolean | undefined = undefined;
  let actionName: string | undefined = undefined;
  let actionDescription: string | undefined = undefined;

  const arg0 = args[0];
  const arg1 = args[1];
  const arg2 = args[2];

  // 1. Check if first argument is a numeric ID
  if (typeof arg0 === 'number') {
    actionId = arg0;
  } else if (typeof arg0 === 'string' && /^\d+$/.test(arg0.trim())) {
    actionId = Number(arg0.trim());
  }

  // 2. Check if second argument is a boolean state (e.g. SignalR hub SendAsync("ActionActivationChanged", id, isActive))
  if (typeof arg1 === 'boolean') {
    isActive = arg1;
  } else if (typeof arg1 === 'string' && (arg1.toLowerCase() === 'true' || arg1.toLowerCase() === 'false')) {
    isActive = arg1.toLowerCase() === 'true';
  } else if (typeof arg1 === 'number' && (arg1 === 0 || arg1 === 1)) {
    isActive = arg1 === 1;
  }

  // 3. Check if third or second argument is an action name
  if (typeof arg2 === 'string' && arg2.trim() !== '') {
    actionName = arg2.trim();
  } else if (typeof arg1 === 'string' && arg1.toLowerCase() !== 'true' && arg1.toLowerCase() !== 'false' && isNaN(Number(arg1))) {
    actionName = arg1.trim();
  }

  // 4. Helper to inspect object payloads
  const inspectObj = (obj: any) => {
    if (!obj || typeof obj !== 'object') return;

    // Check nested wrappers like { data: { ... } } or { result: { ... } }
    const target = (obj.data !== undefined && typeof obj.data === 'object' && obj.data !== null)
      ? obj.data
      : ((obj.result !== undefined && typeof obj.result === 'object' && obj.result !== null) ? obj.result : obj);

    if (actionId === null) {
      const rawId = target.id ?? target.Id ?? target.actionId ?? target.ActionId ?? obj.id ?? obj.Id ?? obj.actionId ?? obj.ActionId;
      if (rawId !== undefined && !isNaN(Number(rawId)) && Number(rawId) > 0) {
        actionId = Number(rawId);
      }
    }

    if (isActive === undefined) {
      if (typeof target.actionActive === 'boolean') isActive = target.actionActive;
      else if (typeof target.ActionActive === 'boolean') isActive = target.ActionActive;
      else if (typeof target.isActive === 'boolean') isActive = target.isActive;
      else if (typeof target.IsActive === 'boolean') isActive = target.IsActive;
      else if (typeof target.active === 'boolean') isActive = target.active;
      else if (typeof target.Active === 'boolean') isActive = target.Active;
      else if (typeof obj.actionActive === 'boolean') isActive = obj.actionActive;
      else if (typeof obj.ActionActive === 'boolean') isActive = obj.ActionActive;
      else if (typeof obj.isActive === 'boolean') isActive = obj.isActive;
      else if (typeof obj.IsActive === 'boolean') isActive = obj.IsActive;
      else if (typeof obj.result === 'boolean') isActive = obj.result;
      else if (typeof obj.Result === 'boolean') isActive = obj.Result;
      else if (typeof obj.data === 'boolean') isActive = obj.data;
      else if (typeof obj.Data === 'boolean') isActive = obj.Data;
    }

    if (!actionName) {
      actionName = target.actionName ?? target.ActionName ?? target.name ?? target.Name ?? obj.actionName ?? obj.ActionName;
    }

    if (!actionDescription) {
      actionDescription = target.actionDescription ?? target.ActionDescription ?? target.description ?? target.Description ?? obj.actionDescription ?? obj.ActionDescription;
    }
  };

  inspectObj(arg0);
  inspectObj(arg1);

  // If arg0 itself was a boolean (e.g. function called with boolean)
  if (typeof arg0 === 'boolean' && isActive === undefined) {
    isActive = arg0;
  }

  return {
    actionId: actionId !== null && !isNaN(actionId) && actionId > 0 ? actionId : null,
    isActive,
    actionName,
    actionDescription,
    raw: arg0
  };
}

export interface ExternalData {
  id: number;
  Id?: number;
  externalName: string;
  ExternalName?: string;
  externalId?: string;
  ExternalId?: string;
  isTriggered: boolean;
  IsTriggered?: boolean;
  actionIds?: number[];
  ActionIds?: number[];
  isActive: boolean;
  IsActive?: boolean;
  powerActive?: boolean;
  PowerActive?: boolean;
  roomId?: number | null;
  RoomId?: number | null;
  roomName?: string | null;
  RoomName?: string | null;
  sectionId?: number | null;
  SectionId?: number | null;
  sectionName?: string | null;
  SectionName?: string | null;
  createdBy?: number;
  CreatedBy?: number;
  createdByName?: string;
  CreatedByName?: string;
  createdOn?: string;
  CreatedOn?: string;
  lastModifiedBy?: number;
  LastModifiedBy?: number;
  lastModifiedByName?: string;
  LastModifiedByName?: string;
  lastModifiedOn?: string | null;
  LastModifiedOn?: string | null;
  isDeleted?: boolean;
  IsDeleted?: boolean;
  personId?: number;
  PersonId?: number;
  peronName?: string;
  PeronName?: string;
  isHidden?: boolean;
  IsHidden?: boolean;
  minimumAccessLevel?: AccessLevel | number | string | null;
  MinimumAccessLevel?: AccessLevel | number | string | null;
  roomPersonId?: number | null;
  RoomPersonId?: number | null;
}

interface DataContextType {
  doors: DoorData[];
  cameras: CameraData[];
  actions: ActionData[];
  externals: ExternalData[];
  utilities: UtilityData[];
  loading: boolean;
  refreshData: () => Promise<RefreshDataResult | void>;
  setDoors: React.Dispatch<React.SetStateAction<DoorData[]>>;
  setCameras: React.Dispatch<React.SetStateAction<CameraData[]>>;
  setActions: React.Dispatch<React.SetStateAction<ActionData[]>>;
  setExternals: React.Dispatch<React.SetStateAction<ExternalData[]>>;
  setUtilities: React.Dispatch<React.SetStateAction<UtilityData[]>>;
}

const getDoorTypeString = (doorType: any) => {
  if (doorType === undefined || doorType === null) return "Main Door";
  const dt = String(doorType).trim();
  if (dt === "3" || dt.toLowerCase() === "maindoor" || dt.toLowerCase() === "main door") return "Main Door";
  if (dt === "2" || dt.toLowerCase() === "garagedoor" || dt.toLowerCase() === "garage door") return "Garage Door";
  if (dt === "1" || dt.toLowerCase() === "backdoor" || dt.toLowerCase() === "back door") return "Back Door";
  if (dt === "4" || dt.toLowerCase() === "gate") return "Gate";
  return `Type ${dt}`;
};

const isMatchingDoor = (d: any) => {
  if (!d) return false;
  const dt = d.doorType ?? d.DoorType ?? d.doorTypeId ?? d.DoorTypeId;
  if (dt !== undefined && dt !== null) {
    const dtStr = String(dt).trim().toLowerCase();
    if (dtStr === '3' || dtStr === '4' || dtStr === 'gate' || dtStr === 'maindoor' || dtStr === 'main door') {
      return true;
    }
  }
  const typeStr = String(d.type ?? d.Type ?? d.doorTypeName ?? d.DoorTypeName ?? '').trim().toLowerCase();
  if (typeStr === 'gate' || typeStr === 'main door' || typeStr === 'maindoor') {
    return true;
  }
  const nameStr = String(d.doorName ?? d.DoorName ?? d.name ?? d.Name ?? '').trim().toLowerCase();
  if (nameStr.includes('gate') || nameStr.includes('main door') || nameStr.includes('maindoor')) {
    return true;
  }
  return false;
};

const buildFullUrl = (url: string | undefined | null) => {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  const baseUrl = `${getBaseUrl()}/storage/`;
  if (trimmed.startsWith('/')) {
    return `${baseUrl}${trimmed.substring(1)}`;
  }
  return `${baseUrl}${trimmed}`;
};

const DataContext = createContext<DataContextType | undefined>(undefined);

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [doors, setDoors] = useState<DoorData[]>([]);
  const [cameras, setCameras] = useState<CameraData[]>([]);
  const [actions, setActions] = useState<ActionData[]>([]);
  const [externals, setExternals] = useState<ExternalData[]>([]);
  const [utilities, setUtilities] = useState<UtilityData[]>([]);
  const [loading, setLoading] = useState(true);
  const isFetchingRef = useRef(false);

  // Sync state to window level for any legacy components reading there
  useEffect(() => {
    (window as any).__cachedDoors = doors;
  }, [doors]);

  useEffect(() => {
    (window as any).__cachedCameras = cameras;
  }, [cameras]);

  useEffect(() => {
    (window as any).__cachedActions = actions;
  }, [actions]);

  useEffect(() => {
    (window as any).__cachedExternals = externals;
  }, [externals]);

  useEffect(() => {
    (window as any).__cachedUtilities = utilities;
  }, [utilities]);

  const refreshData = useCallback(async (): Promise<RefreshDataResult | void> => {
    if (isFetchingRef.current) return;
    if (!localStorage.getItem('auth_token')) {
      setLoading(false);
      return;
    }
    isFetchingRef.current = true;
    
    let unauthorized = false;
    let needsTokenRefresh = false;

    const isHttpAuthError = (err: any) => {
      const status = err?.response?.status;
      return status === 401 || status === 403;
    };

    const inspectResponse = (res: any) => {
      if (res === null || res === undefined) return { valid: false, items: [] as any[] };
      if (typeof res === 'object' && !Array.isArray(res)) {
        const statusFlag = res.status ?? res.Status ?? res.success ?? res.Success;
        if (statusFlag === false) return { valid: false, items: [] as any[] };
      }
      const list = res?.data ?? res?.Data ?? res?.result ?? res?.Result ?? res;
      if (!Array.isArray(list)) return { valid: false, items: [] as any[] };
      return { valid: true, items: list };
    };

    try {
      const [doorsSettled, camerasSettled, actionsSettled, externalsSettled, utilitiesSettled] =
        await Promise.allSettled([
          getAllDoorsByDoorType(3),
          getAllCameras(),
          getAllActions(),
          getAllExternals(),
          getAllUtilities(),
        ]);

      let doorsRes: any = null;
      if (doorsSettled.status === 'fulfilled') {
        doorsRes = doorsSettled.value;
      } else {
        if (isHttpAuthError(doorsSettled.reason)) unauthorized = true;
        needsTokenRefresh = true;
      }

      let camerasRes: any = null;
      if (camerasSettled.status === 'fulfilled') {
        camerasRes = camerasSettled.value;
      } else {
        if (isHttpAuthError(camerasSettled.reason)) unauthorized = true;
        needsTokenRefresh = true;
      }

      let actionsRes: any = null;
      if (actionsSettled.status === 'fulfilled') {
        actionsRes = actionsSettled.value;
      } else {
        if (isHttpAuthError(actionsSettled.reason)) unauthorized = true;
        needsTokenRefresh = true;
      }

      let externalsRes: any = { data: [] };
      if (externalsSettled.status === 'fulfilled') {
        externalsRes = externalsSettled.value;
      } else {
        if (isHttpAuthError(externalsSettled.reason)) unauthorized = true;
        console.warn('Failed to load externals:', externalsSettled.reason);
      }

      let utilitiesRes: any = { data: [] };
      if (utilitiesSettled.status === 'fulfilled') {
        utilitiesRes = utilitiesSettled.value;
      } else {
        if (isHttpAuthError(utilitiesSettled.reason)) unauthorized = true;
        console.warn('Failed to load utilities:', utilitiesSettled.reason);
      }

      const doorsCheck = inspectResponse(doorsRes);
      const camerasCheck = inspectResponse(camerasRes);
      const actionsCheck = inspectResponse(actionsRes);

      if (!doorsCheck.valid || !camerasCheck.valid || !actionsCheck.valid) {
        needsTokenRefresh = true;
      }

      // Parse doors
      const doorsData = doorsCheck.items.filter(
        (d: any) => isMatchingDoor(d) && canViewEntity(d)
      );
      const mappedDoors: DoorData[] = doorsData.map((d: any, index: number) => ({
        id: String(d.id ?? d.Id ?? index),
        doorId: String(d.doorId ?? d.DoorId ?? ''),
        name: d.doorName ?? d.DoorName ?? d.name ?? d.Name ?? `Door ${d.id ?? d.Id ?? index}`,
        doorName: d.doorName ?? d.DoorName ?? d.name ?? d.Name ?? `Door ${d.id ?? d.Id ?? index}`,
        isLocked: d.isLocked ?? d.IsLocked ?? true,
        isOpen: d.isOpen ?? d.IsOpen ?? false,
        doorType: d.doorType ?? d.DoorType,
        doorTypeId: d.doorTypeId ?? d.DoorTypeId ?? d.doorType ?? d.DoorType,
        type: d.type ?? d.Type ?? d.doorTypeName ?? d.DoorTypeName ?? getDoorTypeString(d.doorTypeId ?? d.DoorTypeId ?? d.doorType ?? d.DoorType),
        minimumAccessLevel: d.minimumAccessLevel ?? d.MinimumAccessLevel ?? null,
        openedBy: d.openedBy ?? d.OpenedBy,
        lockedBy: d.lockedBy ?? d.LockedBy,
        unlockedBy: d.unlockedBy ?? d.UnlockedBy,
        roomId: d.roomId ?? d.RoomId ?? d.room?.id ?? d.Room?.Id ?? null,
        roomName: d.roomName ?? d.RoomName ?? d.room?.roomName ?? d.Room?.RoomName ?? null,
        roomPersonId: d.roomPersonId ?? d.RoomPersonId ?? d.room?.personId ?? d.Room?.PersonId ?? null,
        sectionId: d.sectionId ?? d.SectionId ?? d.section?.id ?? d.Section?.Id ?? null,
        sectionName: d.sectionName ?? d.SectionName ?? d.section?.sectionName ?? d.Section?.SectionName ?? null,
        personId: d.personId ?? d.PersonId ?? null,
      }));
      if (doorsCheck.valid) {
        setDoors(mappedDoors);
      }

      // Parse cameras
      const camerasData = filterViewableEntities(camerasCheck.items);
      const mappedCameras: CameraData[] = camerasData.map((c: any, index: number) => {
        const camId = String(c.id ?? c.Id ?? index);
        const rawStream = c.liveStreamUrl ?? c.LiveStreamUrl ?? c.hlsUrl ?? c.HlsUrl ?? c.streamUrl ?? c.StreamUrl ?? c.videoUrl ?? c.VideoUrl ?? c.imgUrl ?? c.ImgUrl;
        const resolvedStreamUrl = camId ? getCameraHlsUrl(camId) : buildFullUrl(rawStream);
        return {
          id: camId,
          name: c.cameraName ?? c.CameraName ?? c.name ?? c.Name ?? `Camera ${camId}`,
          imgUrl: c.imgUrl ?? c.ImgUrl ?? c.imageUrl ?? c.ImageUrl ?? 'https://images.unsplash.com/photo-1558002038-1055907df827?q=80&w=1470&auto=format&fit=crop',
          streamUrl: resolvedStreamUrl,
          cameraId: c.cameraId ?? c.CameraId ?? '',
          ipAddress: c.ipAddress ?? c.IpAddress ?? '',
          username: c.username ?? c.Username ?? null,
          streamPath: c.streamPath ?? c.StreamPath ?? '',
          port: c.port ?? c.Port ?? 0,
          recordings: c.recordings ?? c.Recordings ?? [],
          minimumAccessLevel: c.minimumAccessLevel ?? c.MinimumAccessLevel ?? null,
          roomId: c.roomId ?? c.RoomId ?? c.room?.id ?? c.Room?.Id ?? null,
          roomName: c.roomName ?? c.RoomName ?? c.room?.roomName ?? c.Room?.RoomName ?? null,
          roomPersonId: c.roomPersonId ?? c.RoomPersonId ?? c.room?.personId ?? c.Room?.PersonId ?? null,
          sectionId: c.sectionId ?? c.SectionId ?? c.section?.id ?? c.Section?.Id ?? null,
          sectionName: c.sectionName ?? c.SectionName ?? c.section?.sectionName ?? c.Section?.SectionName ?? null,
          personId: c.personId ?? c.PersonId ?? null,
        };
      });
      if (camerasCheck.valid) {
        setCameras(mappedCameras);
        Promise.all(mappedCameras.map((cam: CameraData) => saveData(STORES.CAMERAS, cam))).catch(e => console.warn('Cam cache save failed:', e));
      }

      // Parse actions
      if (actionsCheck.valid) {
        setActions(actionsCheck.items);
      }

      // Parse externals
      const rawExts = externalsRes?.data ?? externalsRes?.Data ?? externalsRes?.result ?? externalsRes?.Result ?? (Array.isArray(externalsRes) ? externalsRes : []);
      if (Array.isArray(rawExts)) {
        const mappedExts: ExternalData[] = filterViewableEntities(rawExts).map((ext: any, index: number) => ({
          id: Number(ext.id ?? ext.Id ?? index + 1),
          externalName: ext.externalName ?? ext.ExternalName ?? `External ${ext.id ?? ext.Id ?? index + 1}`,
          externalId: ext.externalId ?? ext.ExternalId ?? '',
          isTriggered: ext.isTriggered ?? ext.IsTriggered ?? false,
          actionIds: ext.actionIds ?? ext.ActionIds ?? [],
          isActive: ext.isActive ?? ext.IsActive ?? false,
          powerActive: ext.powerActive ?? ext.PowerActive ?? false,
          roomId: ext.roomId ?? ext.RoomId ?? ext.room?.id ?? ext.Room?.Id ?? null,
          roomName: ext.roomName ?? ext.RoomName ?? ext.room?.roomName ?? ext.Room?.RoomName ?? null,
          roomPersonId: ext.roomPersonId ?? ext.RoomPersonId ?? ext.room?.personId ?? ext.Room?.PersonId ?? null,
          sectionId: ext.sectionId ?? ext.SectionId ?? ext.section?.id ?? ext.Section?.Id ?? null,
          sectionName: ext.sectionName ?? ext.SectionName ?? ext.section?.sectionName ?? ext.Section?.SectionName ?? null,
          createdBy: ext.createdBy ?? ext.CreatedBy,
          createdByName: ext.createdByName ?? ext.CreatedByName,
          createdOn: ext.createdOn ?? ext.CreatedOn,
          lastModifiedBy: ext.lastModifiedBy ?? ext.LastModifiedBy,
          lastModifiedByName: ext.lastModifiedByName ?? ext.LastModifiedByName,
          lastModifiedOn: ext.lastModifiedOn ?? ext.LastModifiedOn,
          isDeleted: ext.isDeleted ?? ext.IsDeleted ?? false,
          isHidden: ext.isHidden ?? ext.IsHidden ?? false,
          personId: ext.personId ?? ext.PersonId,
          peronName: ext.peronName ?? ext.PeronName,
          minimumAccessLevel: ext.minimumAccessLevel ?? ext.MinimumAccessLevel ?? null,
        }));
        setExternals(mappedExts);
      }

      // Parse utilities
      const rawUtilities = utilitiesRes?.data ?? utilitiesRes?.Data ?? utilitiesRes?.result ?? utilitiesRes?.Result ?? (Array.isArray(utilitiesRes) ? utilitiesRes : []);
      if (Array.isArray(rawUtilities)) {
        const mappedUtils = rawUtilities
          .map((u: any, idx: number) => mapRawUtility(u, idx))
          .filter(u => !u.isDeleted);
        setUtilities(mappedUtils);
      }

      const hasRequiredData =
        doorsCheck.valid &&
        camerasCheck.valid &&
        actionsCheck.valid &&
        (doorsCheck.items.length > 0 || camerasCheck.items.length > 0 || actionsCheck.items.length > 0);

      return {
        hasRequiredData,
        needsTokenRefresh: unauthorized || needsTokenRefresh || !hasRequiredData,
        unauthorized,
      };
    } catch (err: any) {
      const isAuth = isHttpAuthError(err);
      if (isAuth) {
        console.warn('DataProvider authorization pending or token invalid (401)');
      } else {
        console.warn('Failed to load data in DataProvider:', err);
      }
      return {
        hasRequiredData: false,
        needsTokenRefresh: true,
        unauthorized: isAuth,
      };
    } finally {
      setLoading(false);
      isFetchingRef.current = false;
    }
  }, []);

  useEffect(() => {
    const loadCachedAndFetch = async () => {
      // First load from IndexedDB
      try {
        const cached = await getAllData(STORES.CAMERAS);
        if (Array.isArray(cached) && cached.length > 0) {
          const normalizedCached = filterViewableEntities(cached as CameraData[]).map((c) => ({
            ...c,
            streamUrl: c.id ? getCameraHlsUrl(c.id) : c.streamUrl,
          }));
          setCameras(normalizedCached);
        }
      } catch (err) {
        console.warn('Cameras IndexedDB cache load failed:', err);
      }
      
      // Perform fresh fetch
      await refreshData();
    };

    loadCachedAndFetch();
  }, [refreshData]);

  // Set up global SignalR subscriptions
  useEffect(() => {
    const handleDoorCreated = (data: any) => {
       if (!isMatchingDoor(data) || !canViewEntity(data)) return;
       setDoors(prev => {
          const doorIdVal = String(data.doorId ?? data.DoorId ?? '');
          const idVal = String(data.id ?? data.Id);
          const nameVal = data.doorName ?? data.DoorName ?? data.name ?? data.Name ?? `Door ${idVal}`;
          const isLockedVal = data.isLocked ?? data.IsLocked ?? true;
          const isOpenVal = data.isOpen ?? data.IsOpen ?? false;
          const dtVal = data.doorType ?? data.DoorType;
          const dtIdVal = data.doorTypeId ?? data.DoorTypeId ?? dtVal;
          
          const newDoor: DoorData = { 
             id: idVal, 
             doorId: doorIdVal,
             name: nameVal,
             doorName: nameVal,
             isLocked: isLockedVal, 
             isOpen: isOpenVal,
             doorType: dtVal,
             doorTypeId: dtIdVal,
             type: data.type ?? data.Type ?? data.doorTypeName ?? data.DoorTypeName ?? getDoorTypeString(dtIdVal),
             minimumAccessLevel: data.minimumAccessLevel ?? data.MinimumAccessLevel ?? null,
             openedBy: data.openedBy ?? data.OpenedBy,
             lockedBy: data.lockedBy ?? data.LockedBy,
             unlockedBy: data.unlockedBy ?? data.UnlockedBy,
             roomId: data.roomId ?? data.RoomId ?? data.room?.id ?? data.Room?.Id ?? null,
             roomName: data.roomName ?? data.RoomName ?? data.room?.roomName ?? data.Room?.RoomName ?? null,
             roomPersonId: data.roomPersonId ?? data.RoomPersonId ?? data.room?.personId ?? data.Room?.PersonId ?? null,
             sectionId: data.sectionId ?? data.SectionId ?? data.section?.id ?? data.Section?.Id ?? null,
             sectionName: data.sectionName ?? data.SectionName ?? data.section?.sectionName ?? data.Section?.SectionName ?? null,
             personId: data.personId ?? data.PersonId ?? null,
          };
          if (prev.find(d => d.id === newDoor.id || (d.doorId && d.doorId === newDoor.id))) return prev;
          return [newDoor, ...prev];
       });
    };

    const handleDoorUpdated = (data: any) => {
       if (!isMatchingDoor(data) || !canViewEntity(data)) {
         const targetId = String(data.id ?? data.Id);
         setDoors(prev => prev.filter(d => String(d.id) !== targetId && (!d.doorId || String(d.doorId) !== targetId)));
         return;
       }

       const doorName = data.doorName ?? data.DoorName ?? data.name ?? data.Name ?? `Door #${data.id ?? data.Id}`;
       const isLocked = data.isLocked ?? data.IsLocked;
       const isOpen = data.isOpen ?? data.IsOpen;

       if (isLocked !== undefined) {
         triggerAppNotification({
           title: doorName,
           message: isLocked ? 'Door Secured & Locked' : 'Door Unlocked',
           type: 'door',
           status: isLocked ? 'locked' : 'unlocked',
           badge: 'Door'
         });
       } else if (isOpen !== undefined) {
         triggerAppNotification({
           title: doorName,
           message: isOpen ? 'Door Opened' : 'Door Closed',
           type: 'door',
           status: isOpen ? 'open' : 'closed',
           badge: 'Door'
         });
       }

       setDoors(prev => prev.map(d => {
         const targetId = String(data.id ?? data.Id);
         if (String(d.id) === targetId || (d.doorId && String(d.doorId) === targetId)) {
           const dtVal = data.doorType ?? data.DoorType ?? d.doorType;
           const dtIdVal = data.doorTypeId ?? data.DoorTypeId ?? d.doorTypeId ?? dtVal;
           return { 
              ...d, 
              name: data.doorName ?? data.DoorName ?? data.name ?? data.Name ?? d.name,
              doorName: data.doorName ?? data.DoorName ?? data.name ?? data.Name ?? d.doorName,
              isLocked: data.isLocked ?? data.IsLocked ?? d.isLocked, 
              isOpen: data.isOpen ?? data.IsOpen ?? d.isOpen,
              doorType: dtVal,
              doorTypeId: dtIdVal,
              type: data.type ?? data.Type ?? data.doorTypeName ?? data.DoorTypeName ?? getDoorTypeString(dtIdVal),
              minimumAccessLevel: data.minimumAccessLevel ?? data.MinimumAccessLevel ?? d.minimumAccessLevel,
              openedBy: data.openedBy ?? data.OpenedBy ?? d.openedBy,
              lockedBy: data.lockedBy ?? data.LockedBy ?? d.lockedBy,
              unlockedBy: data.unlockedBy ?? data.UnlockedBy ?? d.unlockedBy,
              roomId: data.roomId !== undefined ? (data.roomId ?? data.RoomId) : d.roomId,
              roomName: data.roomName ?? data.RoomName ?? d.roomName,
              roomPersonId: data.roomPersonId ?? data.RoomPersonId ?? data.room?.personId ?? data.Room?.PersonId ?? d.roomPersonId,
              sectionId: data.sectionId !== undefined ? (data.sectionId ?? data.SectionId) : d.sectionId,
              sectionName: data.sectionName ?? data.SectionName ?? d.sectionName,
              personId: data.personId ?? data.PersonId ?? d.personId,
           };
         }
         return d;
       }));
    };

    const handleDoorTriggered = (data: any) => {
       if (!isMatchingDoor(data) || !canViewEntity(data)) return;
       const triggeredId = String(data.id ?? data.Id);
       const doorName = data.doorName ?? data.DoorName ?? data.name ?? data.Name ?? `Door #${triggeredId}`;
       const isLocked = data.isLocked ?? data.IsLocked;
       const isOpen = data.isOpen ?? data.IsOpen;

       if (isLocked !== undefined) {
         triggerAppNotification({
           title: doorName,
           message: isLocked ? 'Door Secured & Locked' : 'Door Unlocked',
           type: 'door',
           status: isLocked ? 'locked' : 'unlocked',
           badge: 'Door'
         });
       } else if (isOpen !== undefined) {
         triggerAppNotification({
           title: doorName,
           message: isOpen ? 'Door Opened' : 'Door Closed',
           type: 'door',
           status: isOpen ? 'open' : 'closed',
           badge: 'Door'
         });
       }

       setDoors(prev => prev.map(d => {
         if (String(d.id) === triggeredId || (d.doorId && String(d.doorId) === triggeredId)) {
           return {
             ...d,
             isLocked: data.isLocked ?? data.IsLocked ?? d.isLocked,
             isOpen: data.isOpen ?? data.IsOpen ?? d.isOpen
           };
         }
         return d;
       }));
    };

    const handleDoorDeleted = (data: any) => {
       const deletedId = String(data.id ?? data.Id);
       const deletedDoorId = String(data.doorId ?? data.DoorId ?? '');
       setDoors(prev => prev.filter(d => 
         String(d.id) !== deletedId && 
         (!d.doorId || String(d.doorId) !== deletedId) &&
         (!deletedDoorId || (String(d.id) !== deletedDoorId && String(d.doorId) !== deletedDoorId))
       ));
    };

    const handleCameraCreated = (data: any) => {
       if (!canViewEntity(data)) return;
       setCameras(prev => {
          const camId = String(data.id ?? data.Id);
          const rawStream = data.liveStreamUrl ?? data.LiveStreamUrl;
          const newCam: CameraData = {
            id: camId,
            name: data.cameraName ?? data.CameraName ?? data.name ?? data.Name ?? `Camera ${camId}`,
            imgUrl: data.liveStreamUrl ?? data.LiveStreamUrl ?? 'https://images.unsplash.com/photo-1558002038-1055907df827?q=80&w=1470&auto=format&fit=crop',
            streamUrl: camId ? getCameraHlsUrl(camId) : buildFullUrl(rawStream),
            cameraId: data.cameraId ?? data.CameraId ?? '',
            ipAddress: data.ipAddress ?? data.IpAddress ?? '',
            username: data.username ?? data.Username ?? null,
            streamPath: data.streamPath ?? data.StreamPath ?? '',
            port: data.port ?? data.Port ?? 0,
            recordings: data.recordings ?? data.Recordings ?? [],
            minimumAccessLevel: data.minimumAccessLevel ?? data.MinimumAccessLevel ?? null,
            roomId: data.roomId ?? data.RoomId ?? data.room?.id ?? data.Room?.Id ?? null,
            roomName: data.roomName ?? data.RoomName ?? data.room?.roomName ?? data.Room?.RoomName ?? null,
            roomPersonId: data.roomPersonId ?? data.RoomPersonId ?? data.room?.personId ?? data.Room?.PersonId ?? null,
            sectionId: data.sectionId ?? data.SectionId ?? data.section?.id ?? data.Section?.Id ?? null,
            sectionName: data.sectionName ?? data.SectionName ?? data.section?.sectionName ?? data.Section?.SectionName ?? null,
            personId: data.personId ?? data.PersonId ?? null,
          };
          if (prev.find(c => c.id === newCam.id)) return prev;
          return [newCam, ...prev];
       });
    };

    const handleCameraUpdated = (data: any) => {
       if (!canViewEntity(data)) {
         setCameras(prev => prev.filter(c => String(c.id) !== String(data.id ?? data.Id)));
         return;
       }
       setCameras(prev => prev.map(c => {
         if (String(c.id) === String(data.id ?? data.Id)) {
           const camId = String(data.id ?? data.Id ?? c.id);
           const rawStream = data.liveStreamUrl ?? data.LiveStreamUrl ?? c.streamUrl;
           return {
             ...c,
             name: data.cameraName ?? data.CameraName ?? data.name ?? data.Name ?? c.name,
             imgUrl: data.liveStreamUrl ?? data.LiveStreamUrl ?? c.imgUrl,
             streamUrl: camId ? getCameraHlsUrl(camId) : buildFullUrl(rawStream),
             cameraId: data.cameraId ?? data.CameraId ?? c.cameraId,
             ipAddress: data.ipAddress ?? data.IpAddress ?? c.ipAddress,
             username: data.username ?? data.Username ?? c.username,
             streamPath: data.streamPath ?? data.StreamPath ?? c.streamPath,
             port: data.port ?? data.Port ?? c.port,
             recordings: data.recordings ?? data.Recordings ?? c.recordings,
             minimumAccessLevel: data.minimumAccessLevel ?? data.MinimumAccessLevel ?? c.minimumAccessLevel,
             roomId: data.roomId !== undefined ? (data.roomId ?? data.RoomId) : c.roomId,
             roomName: data.roomName ?? data.RoomName ?? c.roomName,
             roomPersonId: data.roomPersonId ?? data.RoomPersonId ?? data.room?.personId ?? data.Room?.PersonId ?? c.roomPersonId,
             sectionId: data.sectionId !== undefined ? (data.sectionId ?? data.SectionId) : c.sectionId,
             sectionName: data.sectionName ?? data.SectionName ?? c.sectionName,
             personId: data.personId ?? data.PersonId ?? c.personId,
           };
         }
         return c;
       }));
    };

    const handleCameraDeleted = (data: any) => {
       setCameras(prev => prev.filter(c => String(c.id) !== String(data.id ?? data.Id)));
    };

    const handleNewRecording = (data: any) => {
       if (!data) return;
       const targetCameraId = data.cameraId ?? data.CameraId;
       if (!targetCameraId) return;

       setCameras(prev => {
         return prev.map(c => {
           const matchByCameraId = c.cameraId && String(c.cameraId).toLowerCase() === String(targetCameraId).toLowerCase();
           const matchById = String(c.id) === String(targetCameraId);
           
           if (matchByCameraId || matchById) {
             const existingRecordings = c.recordings ?? [];
             const filePath = data.filePath ?? data.FilePath;
             const fileName = data.fileName ?? data.FileName;
             
             const alreadyExists = existingRecordings.some((r: any) => {
               const rPath = r.filePath ?? r.FilePath ?? r.recordingPath ?? r.RecordingPath ?? '';
               const rName = r.fileName ?? r.FileName ?? '';
               return (filePath && rPath === filePath) || (fileName && rName === fileName);
             });
             
             if (alreadyExists) return c;

             const updatedCam = {
               ...c,
               recordings: [data, ...existingRecordings]
             };
             saveData(STORES.CAMERAS, updatedCam).catch(e => console.warn('Cache update on new recording failed:', e));
             return updatedCam;
           }
           return c;
         });
       });
    };

    const handleActionCreated = (...args: any[]) => {
      console.log('[SignalR ActionCreated received]:', args);
      getAllActions().then(res => {
        const dataArray = res?.data ?? res?.Data ?? res?.result ?? res?.Result ?? res ?? [];
        setActions(Array.isArray(dataArray) ? dataArray : []);
      }).catch(e => console.warn('SignalR handleActionCreated error:', e));
    };

    const handleActionUpdated = (...args: any[]) => {
      console.log('[SignalR ActionUpdated received]:', args);
      const parsed = parseActionSignalRPayload(...args);
      console.log('[SignalR ActionUpdated parsed]:', parsed);

      if (parsed.actionId) {
        setActions(prev => prev.map(act => {
          const currId = Number(act.id ?? act.Id);
          if (currId === parsed.actionId) {
            return {
              ...act,
              ...(parsed.isActive !== undefined ? {
                actionActive: parsed.isActive,
                ActionActive: parsed.isActive,
                isActive: parsed.isActive,
                IsActive: parsed.isActive
              } : {}),
              actionName: parsed.actionName ?? act.actionName ?? act.ActionName,
              ActionName: parsed.actionName ?? act.ActionName ?? act.actionName,
              actionDescription: parsed.actionDescription ?? act.actionDescription ?? act.ActionDescription,
              ActionDescription: parsed.actionDescription ?? act.ActionDescription ?? act.actionDescription
            };
          }
          return act;
        }));
      }

      getAllActions().then(res => {
        const dataArray = res?.data ?? res?.Data ?? res?.result ?? res?.Result ?? res ?? [];
        if (Array.isArray(dataArray) && dataArray.length > 0) {
          setActions(dataArray);
        }
      }).catch(e => console.warn('SignalR handleActionUpdated fetch error:', e));
    };

    const handleActionActivationChanged = (...args: any[]) => {
      console.log('[SignalR ActionActivationChanged received]:', args);
      const parsed = parseActionSignalRPayload(...args);
      console.log('[SignalR ActionActivationChanged parsed]:', parsed);

      if (parsed.actionId && parsed.isActive !== undefined) {
        const targetId = parsed.actionId;
        const targetActive = parsed.isActive;
        const actName = parsed.actionName || `Action #${targetId}`;

        triggerAppNotification({
          title: actName,
          message: targetActive ? 'Security action routine enabled' : 'Security action routine disabled',
          type: 'action',
          status: targetActive ? 'active' : 'inactive',
          badge: 'Action'
        });

        setActions(prev => prev.map(act => {
          const currId = Number(act.id ?? act.Id);
          if (currId === targetId) {
            return {
              ...act,
              actionActive: targetActive,
              ActionActive: targetActive,
              isActive: targetActive,
              IsActive: targetActive,
              ...(parsed.actionName ? { actionName: parsed.actionName, ActionName: parsed.actionName } : {})
            };
          }
          return act;
        }));
      }
    };

    const handleActionDeleted = (...args: any[]) => {
      const parsed = parseActionSignalRPayload(...args);
      const actId = parsed.actionId;
      if (actId) {
        setActions(prev => prev.filter(act => Number(act.id ?? act.Id) !== actId));
      }
    };

    const handleActionTriggered = (...args: any[]) => {
      console.log('[SignalR ActionTriggered received]:', args);
      const parsed = parseActionSignalRPayload(...args);
      const actId = parsed.actionId;

      const actName = parsed.actionName || (actId ? `Action #${actId}` : 'Action Routine');
      triggerAppNotification({
        title: actName,
        message: 'Security action routine initiated',
        type: 'action',
        status: 'triggered',
        badge: 'Action'
      });

      if (actId && parsed.isActive !== undefined) {
        setActions(prev => prev.map(act => {
          const currId = Number(act.id ?? act.Id);
          if (currId === actId) {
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
      }
    };

    const handleExternalCreated = (data: any) => {
      getAllExternals().then(res => {
        const rawExts = res?.data ?? res?.Data ?? res?.result ?? res?.Result ?? (Array.isArray(res) ? res : []);
        if (Array.isArray(rawExts)) {
          setExternals(rawExts.map((ext: any, index: number) => ({
            id: Number(ext.id ?? ext.Id ?? index + 1),
            externalName: ext.externalName ?? ext.ExternalName ?? `External ${ext.id ?? ext.Id ?? index + 1}`,
            externalId: ext.externalId ?? ext.ExternalId ?? '',
            isTriggered: ext.isTriggered ?? ext.IsTriggered ?? false,
            actionIds: ext.actionIds ?? ext.ActionIds ?? [],
            isActive: ext.isActive ?? ext.IsActive ?? false,
            powerActive: ext.powerActive ?? ext.PowerActive ?? false,
            roomId: ext.roomId ?? ext.RoomId ?? null,
            roomName: ext.roomName ?? ext.RoomName ?? null,
            sectionId: ext.sectionId ?? ext.SectionId ?? null,
            sectionName: ext.sectionName ?? ext.SectionName ?? null,
            createdBy: ext.createdBy ?? ext.CreatedBy,
            createdByName: ext.createdByName ?? ext.CreatedByName,
            createdOn: ext.createdOn ?? ext.CreatedOn,
            lastModifiedBy: ext.lastModifiedBy ?? ext.LastModifiedBy,
            lastModifiedByName: ext.lastModifiedByName ?? ext.LastModifiedByName,
            lastModifiedOn: ext.lastModifiedOn ?? ext.LastModifiedOn,
            isDeleted: ext.isDeleted ?? ext.IsDeleted ?? false,
            isHidden: ext.isHidden ?? ext.IsHidden ?? false,
            personId: ext.personId ?? ext.PersonId,
            peronName: ext.peronName ?? ext.PeronName
          })));
        }
      }).catch(err => console.warn('SignalR handleExternalCreated error:', err));
    };

    const handleExternalUpdated = (data: any) => {
      console.log('[SignalR ExternalUpdated/ExternalsUpdated received]:', data);
      if (!data) return;
      const targetId = Number(data.id ?? data.Id ?? data.externalId ?? data.ExternalId);
      const targetExtId = String(data.externalId ?? data.ExternalId ?? '');
      const isDeleted = Boolean(data.isDeleted ?? data.IsDeleted ?? false);

      if (isDeleted || !canViewEntity(data)) {
        setExternals(prev => prev.filter(ext => ext.id !== targetId && (!targetExtId || ext.externalId !== targetExtId)));
        return;
      }

      setExternals(prev => {
        const exists = prev.some(ext => ext.id === targetId || (targetExtId && ext.externalId === targetExtId));
        if (!exists && targetId) {
          return [...prev, {
            id: targetId,
            externalName: data.externalName ?? data.ExternalName ?? `External #${targetId}`,
            externalId: data.externalId ?? data.ExternalId ?? '',
            isTriggered: data.isTriggered !== undefined ? Boolean(data.isTriggered) : (data.IsTriggered !== undefined ? Boolean(data.IsTriggered) : false),
            isActive: data.isActive !== undefined ? Boolean(data.isActive) : (data.IsActive !== undefined ? Boolean(data.IsActive) : false),
            powerActive: data.powerActive !== undefined ? Boolean(data.powerActive) : (data.PowerActive !== undefined ? Boolean(data.PowerActive) : true),
            roomId: data.roomId ?? data.RoomId ?? null,
            sectionId: data.sectionId ?? data.SectionId ?? null,
            roomName: data.roomName ?? data.RoomName ?? null,
            sectionName: data.sectionName ?? data.SectionName ?? null,
            roomPersonId: data.roomPersonId ?? data.RoomPersonId ?? data.room?.personId ?? data.Room?.PersonId ?? null,
            minimumAccessLevel: data.minimumAccessLevel ?? data.MinimumAccessLevel ?? null,
            actionIds: data.actionIds ?? data.ActionIds ?? [],
            createdBy: data.createdBy ?? data.CreatedBy,
            createdByName: data.createdByName ?? data.CreatedByName,
            createdOn: data.createdOn ?? data.CreatedOn,
            lastModifiedBy: data.lastModifiedBy ?? data.LastModifiedBy,
            lastModifiedByName: data.lastModifiedByName ?? data.LastModifiedByName,
            lastModifiedOn: data.lastModifiedOn ?? data.LastModifiedOn,
            isDeleted: false,
            isHidden: data.isHidden ?? data.IsHidden ?? false
          }];
        }

        return prev.map(ext => {
          if (ext.id === targetId || (targetExtId && ext.externalId === targetExtId)) {
            return {
              ...ext,
              externalName: data.externalName ?? data.ExternalName ?? ext.externalName,
              externalId: data.externalId ?? data.ExternalId ?? ext.externalId,
              isTriggered: data.isTriggered !== undefined ? Boolean(data.isTriggered) : (data.IsTriggered !== undefined ? Boolean(data.IsTriggered) : ext.isTriggered),
              isActive: data.isActive !== undefined ? Boolean(data.isActive) : (data.IsActive !== undefined ? Boolean(data.IsActive) : ext.isActive),
              powerActive: data.powerActive !== undefined ? Boolean(data.powerActive) : (data.PowerActive !== undefined ? Boolean(data.PowerActive) : ext.powerActive),
              roomId: data.roomId !== undefined ? (data.roomId ?? data.RoomId) : ext.roomId,
              sectionId: data.sectionId !== undefined ? (data.sectionId ?? data.SectionId) : ext.sectionId,
              roomName: data.roomName ?? data.RoomName ?? ext.roomName,
              sectionName: data.sectionName ?? data.SectionName ?? ext.sectionName,
              roomPersonId: data.roomPersonId ?? data.RoomPersonId ?? data.room?.personId ?? data.Room?.PersonId ?? ext.roomPersonId,
              minimumAccessLevel: data.minimumAccessLevel ?? data.MinimumAccessLevel ?? ext.minimumAccessLevel,
              actionIds: data.actionIds ?? data.ActionIds ?? ext.actionIds,
              createdBy: data.createdBy ?? data.CreatedBy ?? ext.createdBy,
              createdByName: data.createdByName ?? data.CreatedByName ?? ext.createdByName,
              createdOn: data.createdOn ?? data.CreatedOn ?? ext.createdOn,
              lastModifiedBy: data.lastModifiedBy ?? data.LastModifiedBy ?? ext.lastModifiedBy,
              lastModifiedByName: data.lastModifiedByName ?? data.LastModifiedByName ?? ext.lastModifiedByName,
              lastModifiedOn: data.lastModifiedOn ?? data.LastModifiedOn ?? ext.lastModifiedOn,
              isHidden: data.isHidden !== undefined ? Boolean(data.isHidden ?? data.IsHidden) : ext.isHidden
            };
          }
          return ext;
        });
      });

      // Background sync to ensure full relational details like room and section names
      getAllExternals().then(res => {
        const rawExts = res?.data ?? res?.Data ?? res?.result ?? res?.Result ?? (Array.isArray(res) ? res : []);
        if (Array.isArray(rawExts) && rawExts.length > 0) {
          setExternals(filterViewableEntities(rawExts).map((ext: any, index: number) => ({
            id: Number(ext.id ?? ext.Id ?? index + 1),
            externalName: ext.externalName ?? ext.ExternalName ?? `External ${ext.id ?? ext.Id ?? index + 1}`,
            externalId: ext.externalId ?? ext.ExternalId ?? '',
            isTriggered: ext.isTriggered ?? ext.IsTriggered ?? false,
            actionIds: ext.actionIds ?? ext.ActionIds ?? [],
            isActive: ext.isActive ?? ext.IsActive ?? false,
            powerActive: ext.powerActive ?? ext.PowerActive ?? false,
            roomId: ext.roomId ?? ext.RoomId ?? null,
            roomName: ext.roomName ?? ext.RoomName ?? null,
            roomPersonId: ext.roomPersonId ?? ext.RoomPersonId ?? ext.room?.personId ?? ext.Room?.PersonId ?? null,
            sectionId: ext.sectionId ?? ext.SectionId ?? null,
            sectionName: ext.sectionName ?? ext.SectionName ?? null,
            createdBy: ext.createdBy ?? ext.CreatedBy,
            createdByName: ext.createdByName ?? ext.CreatedByName,
            createdOn: ext.createdOn ?? ext.CreatedOn,
            lastModifiedBy: ext.lastModifiedBy ?? ext.LastModifiedBy,
            lastModifiedByName: ext.lastModifiedByName ?? ext.LastModifiedByName,
            lastModifiedOn: ext.lastModifiedOn ?? ext.LastModifiedOn,
            isDeleted: ext.isDeleted ?? ext.IsDeleted ?? false,
            isHidden: ext.isHidden ?? ext.IsHidden ?? false,
            personId: ext.personId ?? ext.PersonId,
            peronName: ext.peronName ?? ext.PeronName,
            minimumAccessLevel: ext.minimumAccessLevel ?? ext.MinimumAccessLevel ?? null,
          })));
        }
      }).catch(err => console.warn('SignalR getAllExternals background fetch error:', err));
    };

    const handleExternalTriggered = (data: any) => {
      if (!data || !canViewEntity(data)) return;
      const targetId = Number(data.id ?? data.Id);
      const targetExtId = String(data.externalId ?? data.ExternalId ?? '');
      const isTrig = data.isTriggered !== undefined ? Boolean(data.isTriggered) : (data.IsTriggered !== undefined ? Boolean(data.IsTriggered) : true);
      const isAct = data.isActive !== undefined ? Boolean(data.isActive) : (data.IsActive !== undefined ? Boolean(data.IsActive) : undefined);
      const extName = data.externalName ?? data.ExternalName ?? (targetExtId || (targetId ? `External #${targetId}` : 'External Sensor'));

      if (isTrig) {
        triggerAppNotification({
          title: extName,
          message: 'External perimeter sensor triggered!',
          type: 'external',
          status: 'triggered',
          badge: 'External'
        });
      }

      setExternals(prev => prev.map(ext => {
        if (ext.id === targetId || (targetExtId && ext.externalId === targetExtId)) {
          return {
            ...ext,
            isTriggered: isTrig,
            isActive: isAct !== undefined ? isAct : ext.isActive
          };
        }
        return ext;
      }));
    };

    const handleExternalActivationChanged = (data: any) => {
      if (!data || !canViewEntity(data)) return;
      const targetId = Number(data.id ?? data.Id);
      const targetExtId = String(data.externalId ?? data.ExternalId ?? '');
      let isActive: boolean | undefined = undefined;
      if (data?.isActive !== undefined) isActive = Boolean(data.isActive);
      else if (data?.IsActive !== undefined) isActive = Boolean(data.IsActive);
      
      let isTriggered: boolean | undefined = undefined;
      if (data?.isTriggered !== undefined) isTriggered = Boolean(data.isTriggered);
      else if (data?.IsTriggered !== undefined) isTriggered = Boolean(data.IsTriggered);

      const extName = data.externalName ?? data.ExternalName ?? (targetExtId || (targetId ? `External #${targetId}` : 'External Device'));

      if (isActive !== undefined) {
        triggerAppNotification({
          title: extName,
          message: isActive ? 'External device enabled' : 'External device disabled',
          type: 'external',
          status: isActive ? 'active' : 'inactive',
          badge: 'External'
        });
      }

      setExternals(prev => prev.map(ext => {
        if (ext.id === targetId || (targetExtId && ext.externalId === targetExtId)) {
          return {
            ...ext,
            isActive: isActive !== undefined ? isActive : ext.isActive,
            isTriggered: isTriggered !== undefined ? isTriggered : ext.isTriggered
          };
        }
        return ext;
      }));
    };

    const handleExternalDeleted = (data: any) => {
      if (!data) return;
      const targetId = Number(data.id ?? data.Id);
      const targetExtId = String(data.externalId ?? data.ExternalId ?? '');
      setExternals(prev => prev.filter(ext => ext.id !== targetId && (!targetExtId || ext.externalId !== targetExtId)));
    };

    const handleUtilityCreated = (rawArg: any) => {
      const data = rawArg?.data ?? rawArg?.Data ?? rawArg?.result ?? rawArg?.Result ?? rawArg;
      if (!data || typeof data !== 'object') return;
      const created = mapRawUtility(data);
      if (!created.id || created.isDeleted) return;

      setUtilities(prev => {
        const exists = prev.some(u => u.id === created.id || (created.utilityId && u.utilityId === created.utilityId));
        if (exists) {
          return prev.map(u => (u.id === created.id ? { ...u, ...created } : u));
        }
        return [created, ...prev];
      });
    };

    const handleUtilityUpdated = (rawArg: any) => {
      const data = rawArg?.data ?? rawArg?.Data ?? rawArg?.result ?? rawArg?.Result ?? rawArg;
      if (!data || typeof data !== 'object') return;
      const targetId = Number(data.id ?? data.Id ?? 0);
      if (!targetId) return;

      const isDeleted = Boolean(data.isDeleted ?? data.IsDeleted ?? false);
      if (isDeleted) {
        setUtilities(prev => prev.filter(u => u.id !== targetId));
        return;
      }

      const incomingType = (data.utilityType ?? data.UtilityType) !== undefined
        ? normalizeUtilityType(data.utilityType ?? data.UtilityType)
        : undefined;
      const incomingComp = (data.utilityComponent !== undefined || data.UtilityComponent !== undefined)
        ? normalizeUtilityComponent(data.utilityComponent ?? data.UtilityComponent)
        : undefined;
      const incomingActive = (data.isActive !== undefined || data.IsActive !== undefined)
        ? Boolean(data.isActive ?? data.IsActive)
        : undefined;

      setUtilities(prev => {
        const existing = prev.find(u => u.id === targetId);
        const effectiveType = incomingType ?? existing?.utilityType ?? UtilityType.Electricity;
        const effectiveComp = incomingComp !== undefined ? incomingComp : existing?.utilityComponent ?? null;
        const effectiveName = data.utilityName ?? data.UtilityName ?? existing?.utilityName ?? `Utility #${targetId}`;

        // Only fire a visible alert notification when state transitions or Emergency severity escalates
        if (isUtilityVisibleForRole(effectiveType)) {
          const isEmergency = effectiveType === UtilityType.Emergency;
          const isSevereEmergency =
            effectiveComp === UtilityComponent.EmergencyMild ||
            effectiveComp === UtilityComponent.EmergencySevere ||
            effectiveComp === UtilityComponent.EmergencyCritical;
          const emergencyChanged =
            isEmergency &&
            isSevereEmergency &&
            existing &&
            (existing.utilityComponent !== effectiveComp || (incomingActive === true && !existing.isActive));

          if (emergencyChanged) {
            triggerAppNotification({
              title: effectiveName,
              message: `Emergency Alert: ${getUtilityComponentLabel(effectiveComp)}`,
              type: 'utility',
              status: 'triggered',
              badge: 'Emergency'
            });
          } else if (existing && incomingActive !== undefined && existing.isActive !== incomingActive) {
            triggerAppNotification({
              title: effectiveName,
              message: incomingActive ? 'Utility activated' : 'Utility deactivated',
              type: 'utility',
              status: incomingActive ? 'active' : 'inactive',
              badge: 'Utility'
            });
          }
        }

        const toOptNum = (v1: any, v2: any, fallback?: number | null) => {
          const raw = v1 !== undefined ? v1 : v2;
          if (raw === undefined) return fallback;
          if (raw === null || raw === '') return null;
          const n = Number(raw);
          return isNaN(n) ? fallback : n;
        };

        if (!existing) {
          return [...prev, mapRawUtility(data)];
        }

        const rawActions = data.actionIds ?? data.ActionIds;

        return prev.map(u => {
          if (u.id !== targetId) return u;
          return {
            ...u,
            utilityName: data.utilityName ?? data.UtilityName ?? u.utilityName,
            utilityId: data.utilityId ?? data.UtilityId ?? u.utilityId,
            utilityType: incomingType ?? u.utilityType,
            utilityComponent: incomingComp !== undefined ? incomingComp : u.utilityComponent,
            isActive: incomingActive !== undefined ? incomingActive : u.isActive,
            timeOut: toOptNum(data.timeOut, data.TimeOut, u.timeOut),
            currentLevel: toOptNum(data.currentLevel, data.CurrentLevel, u.currentLevel),
            voltageLevel: toOptNum(data.voltageLevel, data.VoltageLevel, u.voltageLevel),
            powerConsumption: toOptNum(data.powerConsumption, data.PowerConsumption, u.powerConsumption),
            powerConsumptionToday: toOptNum(data.powerConsumptionToday, data.PowerConsumptionToday, u.powerConsumptionToday),
            currentWaterLevel: toOptNum(data.currentWaterLevel, data.CurrentWaterLevel, u.currentWaterLevel),
            maxWaterLevel: toOptNum(data.maxWaterLevel, data.MaxWaterLevel, u.maxWaterLevel),
            minWaterLevel: toOptNum(data.minWaterLevel, data.MinWaterLevel, u.minWaterLevel),
            actionIds: Array.isArray(rawActions) ? rawActions.map((a: any) => Number(a)).filter((n: number) => !isNaN(n)) : u.actionIds,
          };
        });
      });
    };

    const handleUtilityDeleted = (rawArg: any) => {
      const data = rawArg?.data ?? rawArg?.Data ?? rawArg?.result ?? rawArg?.Result ?? rawArg;
      if (data === null || data === undefined) return;
      const targetId = typeof data === 'object' ? Number(data.id ?? data.Id) : Number(data);
      const targetUtilityId = typeof data === 'object' ? String(data.utilityId ?? data.UtilityId ?? '') : '';

      setUtilities(prev => prev.filter(u =>
        (!targetId || u.id !== targetId) &&
        (!targetUtilityId || u.utilityId !== targetUtilityId)
      ));
    };

    homeSecurityHubConnection.on("DoorCreated", handleDoorCreated);
    homeSecurityHubConnection.on("DoorUpdated", handleDoorUpdated);
    homeSecurityHubConnection.on("DoorTriggered", handleDoorTriggered);
    homeSecurityHubConnection.on("DoorDeleted", handleDoorDeleted);
    homeSecurityHubConnection.on("CameraCreated", handleCameraCreated);
    homeSecurityHubConnection.on("CameraUpdated", handleCameraUpdated);
    homeSecurityHubConnection.on("CameraDeleted", handleCameraDeleted);
    homeSecurityHubConnection.on("NewRecording", handleNewRecording);
    homeSecurityHubConnection.on("ActionCreated", handleActionCreated);
    homeSecurityHubConnection.on("ActionUpdated", handleActionUpdated);
    homeSecurityHubConnection.on("ActionActivationChanged", handleActionActivationChanged);
    homeSecurityHubConnection.on("ActionDeleted", handleActionDeleted);
    homeSecurityHubConnection.on("ActionTriggered", handleActionTriggered);
    homeSecurityHubConnection.on("ExternalCreated", handleExternalCreated);
    homeSecurityHubConnection.on("ExternalsCreated", handleExternalCreated);
    homeSecurityHubConnection.on("ExternalUpdated", handleExternalUpdated);
    homeSecurityHubConnection.on("ExternalsUpdated", handleExternalUpdated);
    homeSecurityHubConnection.on("ExternalActivationChanged", handleExternalActivationChanged);
    homeSecurityHubConnection.on("ExternalsActivationChanged", handleExternalActivationChanged);
    homeSecurityHubConnection.on("ExternalTriggered", handleExternalTriggered);
    homeSecurityHubConnection.on("ExternalsTriggered", handleExternalTriggered);
    homeSecurityHubConnection.on("ExternalDeleted", handleExternalDeleted);
    homeSecurityHubConnection.on("ExternalsDeleted", handleExternalDeleted);
    homeSecurityHubConnection.on("UtilityCreated", handleUtilityCreated);
    homeSecurityHubConnection.on("utilityCreated", handleUtilityCreated);
    homeSecurityHubConnection.on("UtilityUpdated", handleUtilityUpdated);
    homeSecurityHubConnection.on("utilityUpdated", handleUtilityUpdated);
    homeSecurityHubConnection.on("UtilityDeleted", handleUtilityDeleted);
    homeSecurityHubConnection.on("utilityDeleted", handleUtilityDeleted);

    return () => {
      homeSecurityHubConnection.off("DoorCreated", handleDoorCreated);
      homeSecurityHubConnection.off("DoorUpdated", handleDoorUpdated);
      homeSecurityHubConnection.off("DoorTriggered", handleDoorTriggered);
      homeSecurityHubConnection.off("DoorDeleted", handleDoorDeleted);
      homeSecurityHubConnection.off("CameraCreated", handleCameraCreated);
      homeSecurityHubConnection.off("CameraUpdated", handleCameraUpdated);
      homeSecurityHubConnection.off("CameraDeleted", handleCameraDeleted);
      homeSecurityHubConnection.off("NewRecording", handleNewRecording);
      homeSecurityHubConnection.off("ActionCreated", handleActionCreated);
      homeSecurityHubConnection.off("ActionUpdated", handleActionUpdated);
      homeSecurityHubConnection.off("ActionActivationChanged", handleActionActivationChanged);
      homeSecurityHubConnection.off("ActionDeleted", handleActionDeleted);
      homeSecurityHubConnection.off("ActionTriggered", handleActionTriggered);
      homeSecurityHubConnection.off("ExternalCreated", handleExternalCreated);
      homeSecurityHubConnection.off("ExternalsCreated", handleExternalCreated);
      homeSecurityHubConnection.off("ExternalUpdated", handleExternalUpdated);
      homeSecurityHubConnection.off("ExternalsUpdated", handleExternalUpdated);
      homeSecurityHubConnection.off("ExternalActivationChanged", handleExternalActivationChanged);
      homeSecurityHubConnection.off("ExternalsActivationChanged", handleExternalActivationChanged);
      homeSecurityHubConnection.off("ExternalTriggered", handleExternalTriggered);
      homeSecurityHubConnection.off("ExternalsTriggered", handleExternalTriggered);
      homeSecurityHubConnection.off("ExternalDeleted", handleExternalDeleted);
      homeSecurityHubConnection.off("ExternalsDeleted", handleExternalDeleted);
      homeSecurityHubConnection.off("UtilityCreated", handleUtilityCreated);
      homeSecurityHubConnection.off("utilityCreated", handleUtilityCreated);
      homeSecurityHubConnection.off("UtilityUpdated", handleUtilityUpdated);
      homeSecurityHubConnection.off("utilityUpdated", handleUtilityUpdated);
      homeSecurityHubConnection.off("UtilityDeleted", handleUtilityDeleted);
      homeSecurityHubConnection.off("utilityDeleted", handleUtilityDeleted);
    };
  }, []);

  return (
    <DataContext.Provider value={{ doors, cameras, actions, externals, utilities, loading, refreshData, setDoors, setCameras, setActions, setExternals, setUtilities }}>
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
};

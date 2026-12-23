import { getUserDetails, getStoredAppNamesList } from './api';
import { getUserRoleNormalized } from './utilityHelpers';

export enum AccessLevel {
  Owner = 1,
  Wife = 2,
  Child = 3,
  Relative = 4,
  Visitor = 5,
}

export const ACCESS_LEVEL_LABELS: Record<AccessLevel, string> = {
  [AccessLevel.Owner]: 'Owner',
  [AccessLevel.Wife]: 'Wife',
  [AccessLevel.Child]: 'Child',
  [AccessLevel.Relative]: 'Relative',
  [AccessLevel.Visitor]: 'Visitor',
};

const toPositiveInt = (val: any): number | null => {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return !isNaN(n) && n > 0 ? n : null;
};

export function normalizeAccessLevel(val: any): AccessLevel | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && val >= AccessLevel.Owner && val <= AccessLevel.Visitor) {
    return val as AccessLevel;
  }
  const str = String(val).trim();
  const num = Number(str);
  if (str !== '' && !isNaN(num) && num >= AccessLevel.Owner && num <= AccessLevel.Visitor) {
    return num as AccessLevel;
  }
  const lower = str.toLowerCase().replace(/[\s_-]+/g, '');
  if (lower === 'owner') return AccessLevel.Owner;
  if (lower === 'wife') return AccessLevel.Wife;
  if (lower === 'child') return AccessLevel.Child;
  if (lower === 'relative') return AccessLevel.Relative;
  if (lower === 'visitor') return AccessLevel.Visitor;
  return null;
}

export function getAccessLevelLabel(val: any): string {
  const level = normalizeAccessLevel(val);
  return level !== null ? ACCESS_LEVEL_LABELS[level] : '';
}

export function getCurrentAccessContext(): {
  currentPersonId: number | null;
  userAccessLevel: AccessLevel;
  isOwner: boolean;
} {
  const user = getUserDetails();
  const currentPersonId = toPositiveInt(
    user?.personId ?? user?.PersonId ?? user?.id ?? user?.Id
  );

  // Check explicit role/access level on userDetails
  const roleNormalized = getUserRoleNormalized();
  const byName = normalizeAccessLevel(roleNormalized);
  if (byName !== null) {
    return {
      currentPersonId,
      userAccessLevel: byName,
      isOwner: byName === AccessLevel.Owner,
    };
  }

  const byId = normalizeAccessLevel(
    user?.accessLevel ??
      user?.AccessLevel ??
      user?.roleId ??
      user?.RoleId ??
      user?.role?.id ??
      user?.Role?.Id
  );
  if (byId !== null) {
    return {
      currentPersonId,
      userAccessLevel: byId,
      isOwner: byId === AccessLevel.Owner,
    };
  }

  return {
    currentPersonId,
    userAccessLevel: AccessLevel.Visitor,
    isOwner: false,
  };
}

export function isOwnerAccess(): boolean {
  return getCurrentAccessContext().isOwner;
}

function findRoomInAppNames(roomId: number | null, roomName?: string | null): any | null {
  try {
    const appNames = getStoredAppNamesList();
    if (!appNames || typeof appNames !== 'object') return null;

    const lists = [
      appNames.roomIdNames,
      appNames.RoomIdNames,
      appNames.result?.roomIdNames,
      appNames.result?.RoomIdNames,
      appNames.Result?.roomIdNames,
      appNames.Result?.RoomIdNames,
    ];
    const roomList = lists.find((arr) => Array.isArray(arr));
    if (!Array.isArray(roomList)) return null;

    if (roomId !== null) {
      const byId = roomList.find((r: any) => toPositiveInt(r?.id ?? r?.Id) === roomId);
      if (byId) return byId;
    }

    if (roomName) {
      const target = String(roomName).trim().toLowerCase();
      if (target) {
        const matches = roomList.filter(
          (r: any) => String(r?.name ?? r?.Name ?? r?.roomName ?? r?.RoomName ?? '').trim().toLowerCase() === target
        );
        if (matches.length === 1) return matches[0];
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function resolveEntitySpatialInfo(item: any): {
  roomId: number | null;
  sectionId: number | null;
  roomPersonId: number | null;
  hasRoom: boolean;
  hasSection: boolean;
} {
  if (!item || typeof item !== 'object') {
    return { roomId: null, sectionId: null, roomPersonId: null, hasRoom: false, hasSection: false };
  }

  const roomObj = item.room ?? item.Room;
  const sectionObj = item.section ?? item.Section;

  const roomId = toPositiveInt(
    item.roomId ?? item.RoomId ?? roomObj?.id ?? roomObj?.Id
  );
  const rawRoomName = item.roomName ?? item.RoomName ?? roomObj?.roomName ?? roomObj?.RoomName ?? roomObj?.name ?? roomObj?.Name;
  const matchedRoom = findRoomInAppNames(roomId, rawRoomName);

  const sectionId = toPositiveInt(
    item.sectionId ??
      item.SectionId ??
      sectionObj?.id ??
      sectionObj?.Id ??
      matchedRoom?.sectionId ??
      matchedRoom?.SectionId
  );
  const rawSectionName =
    item.sectionName ??
    item.SectionName ??
    sectionObj?.sectionName ??
    sectionObj?.SectionName ??
    sectionObj?.name ??
    sectionObj?.Name;

  // Determine the personId of the attached room (if any)
  let roomPersonId = toPositiveInt(
    item.roomPersonId ??
      item.RoomPersonId ??
      roomObj?.personId ??
      roomObj?.PersonId ??
      matchedRoom?.personId ??
      matchedRoom?.PersonId
  );

  // If the item explicitly carries roomId and room wasn't in AppNamesDetailList, check item.personId as fallback
  if (roomPersonId === null && (roomId !== null || Boolean(rawRoomName)) && !matchedRoom) {
    roomPersonId = toPositiveInt(item.personId ?? item.PersonId);
  }

  const hasRoom = roomId !== null || Boolean(rawRoomName && String(rawRoomName).trim() !== '');
  const hasSection = sectionId !== null || Boolean(rawSectionName && String(rawSectionName).trim() !== '');

  return {
    roomId,
    sectionId,
    roomPersonId,
    hasRoom,
    hasSection,
  };
}

/**
 * Visibility rules (non-Owner):
 * 1. If item is attached to another user's room (room has a personId !== currentUser.personId), hide it.
 * 2. If item has MinimumAccessLevel set and user's AccessLevel value is greater than MinimumAccessLevel (i.e. lower privilege), hide it.
 * Owner role bypasses all restrictions.
 */
export function canViewEntity(item: any): boolean {
  if (!item) return false;
  const { currentPersonId, userAccessLevel, isOwner } = getCurrentAccessContext();
  if (isOwner) return true;

  const minLevel = normalizeAccessLevel(
    item.minimumAccessLevel ?? item.MinimumAccessLevel
  );
  if (minLevel !== null && userAccessLevel > minLevel) {
    return false;
  }

  const { hasRoom, roomPersonId } = resolveEntitySpatialInfo(item);
  if (hasRoom && roomPersonId !== null && roomPersonId > 0) {
    if (!currentPersonId || roomPersonId !== currentPersonId) {
      return false;
    }
  }

  return true;
}

/**
 * Control rules (non-Owner):
 * Only items directly attached to sections (no room) or attached to rooms WITHOUT a personId
 * can be controlled by the logged-in user (and must also satisfy MinimumAccessLevel).
 * Owner role can control everything.
 */
export function canControlEntity(item: any): boolean {
  if (!item) return false;
  if (!canViewEntity(item)) return false;

  const { isOwner } = getCurrentAccessContext();
  if (isOwner) return true;

  const { hasRoom, hasSection, roomPersonId } = resolveEntitySpatialInfo(item);

  if (hasRoom) {
    return roomPersonId === null || roomPersonId === 0;
  }

  if (hasSection) {
    return true;
  }

  // Fallback for items without spatial metadata: allow unless roomPersonId restricts it
  return roomPersonId === null || roomPersonId === 0;
}

export function filterViewableEntities<T>(items: T[]): T[] {
  if (!Array.isArray(items)) return [];
  return items.filter((item) => canViewEntity(item));
}

import { getUserDetails, getStoredAppNamesList } from './api';

export enum UtilityType {
  Electricity = 1,
  Water = 2,
  Gas = 3,
  HVAC = 4,
  Telecommunication = 5,
  Irrigation = 6,
  Emergency = 7,
}

export enum UtilityComponent {
  Generator = 0,
  SolarPanel = 1,
  WaterTank = 2,
  WaterPump = 3,
  WaterMeter = 4,
  GasCylinder = 5,
  AirConditioner = 6,
  Heater = 7,
  EmergencyNone = 8,
  EmergencyMild = 9,
  EmergencySevere = 10,
  EmergencyCritical = 11,
  SwimmingPool = 12,
}

export interface UtilityData {
  id: number;
  Id?: number;
  personId?: number;
  PersonId?: number;
  utilityName: string;
  UtilityName?: string;
  utilityId: string;
  UtilityId?: string;
  utilityType: UtilityType;
  UtilityType?: UtilityType;
  utilityComponent: UtilityComponent | null;
  UtilityComponent?: UtilityComponent | null;
  utilityComponentName?: string | null;
  isActive: boolean;
  IsActive?: boolean;
  timeOut?: number | null;
  TimeOut?: number | null;
  // Electricity & HVAC
  currentLevel?: number | null;
  CurrentLevel?: number | null;
  voltageLevel?: number | null;
  VoltageLevel?: number | null;
  powerConsumption?: number | null;
  PowerConsumption?: number | null;
  powerConsumptionToday?: number | null;
  PowerConsumptionToday?: number | null;
  // Emergencies
  actionIds?: number[];
  ActionIds?: number[];
  // Water
  currentWaterLevel?: number | null;
  CurrentWaterLevel?: number | null;
  maxWaterLevel?: number | null;
  MaxWaterLevel?: number | null;
  minWaterLevel?: number | null;
  MinWaterLevel?: number | null;
  // BaseDefaultDto metadata
  createdBy?: number;
  createdByName?: string;
  createdOn?: string;
  lastModifiedBy?: number;
  lastModifiedByName?: string;
  lastModifiedOn?: string | null;
  isDeleted?: boolean;
  isHidden?: boolean;
}

export const UTILITY_TYPE_LABELS: Record<UtilityType, string> = {
  [UtilityType.Electricity]: 'Electricity',
  [UtilityType.Water]: 'Water',
  [UtilityType.Gas]: 'Gas',
  [UtilityType.HVAC]: 'HVAC',
  [UtilityType.Telecommunication]: 'Telecommunication',
  [UtilityType.Irrigation]: 'Irrigation',
  [UtilityType.Emergency]: 'Emergency',
};

export const UTILITY_COMPONENT_LABELS: Record<UtilityComponent, string> = {
  [UtilityComponent.Generator]: 'Generator',
  [UtilityComponent.SolarPanel]: 'Solar Panel',
  [UtilityComponent.WaterTank]: 'Water Tank',
  [UtilityComponent.WaterPump]: 'Water Pump',
  [UtilityComponent.WaterMeter]: 'Water Meter',
  [UtilityComponent.GasCylinder]: 'Gas Cylinder',
  [UtilityComponent.AirConditioner]: 'Air Conditioner',
  [UtilityComponent.Heater]: 'Heater',
  [UtilityComponent.EmergencyNone]: 'Emergency None',
  [UtilityComponent.EmergencyMild]: 'Emergency Mild',
  [UtilityComponent.EmergencySevere]: 'Emergency Severe',
  [UtilityComponent.EmergencyCritical]: 'Emergency Critical',
  [UtilityComponent.SwimmingPool]: 'Swimming Pool',
};

export const DEFAULT_COMPONENTS_BY_TYPE: Record<UtilityType, UtilityComponent[]> = {
  [UtilityType.Electricity]: [UtilityComponent.Generator, UtilityComponent.SolarPanel],
  [UtilityType.Water]: [UtilityComponent.WaterTank, UtilityComponent.WaterPump, UtilityComponent.WaterMeter],
  [UtilityType.Gas]: [UtilityComponent.GasCylinder],
  [UtilityType.HVAC]: [UtilityComponent.AirConditioner, UtilityComponent.Heater],
  [UtilityType.Telecommunication]: [],
  [UtilityType.Irrigation]: [UtilityComponent.WaterPump, UtilityComponent.WaterMeter, UtilityComponent.WaterTank],
  [UtilityType.Emergency]: [
    UtilityComponent.EmergencyNone,
    UtilityComponent.EmergencyMild,
    UtilityComponent.EmergencySevere,
    UtilityComponent.EmergencyCritical,
  ],
};

export const ALL_UTILITY_TYPES: UtilityType[] = [
  UtilityType.Electricity,
  UtilityType.Water,
  UtilityType.Gas,
  UtilityType.HVAC,
  UtilityType.Telecommunication,
  UtilityType.Irrigation,
  UtilityType.Emergency,
];

export const WIFE_CHILD_UTILITY_TYPES: UtilityType[] = [
  UtilityType.Emergency,
  UtilityType.Water,
  UtilityType.Irrigation,
  UtilityType.Gas,
];

export function normalizeUtilityType(val: any): UtilityType {
  if (typeof val === 'number' && val >= 1 && val <= 7) {
    return val as UtilityType;
  }
  const str = String(val ?? '').trim();
  const num = Number(str);
  if (str !== '' && !isNaN(num) && num >= 1 && num <= 7) {
    return num as UtilityType;
  }
  const lower = str.toLowerCase().replace(/[\s_-]+/g, '');
  if (lower === 'electricity' || lower === 'electric' || lower === 'power') return UtilityType.Electricity;
  if (lower === 'water') return UtilityType.Water;
  if (lower === 'gas') return UtilityType.Gas;
  if (lower === 'hvac') return UtilityType.HVAC;
  if (lower === 'telecommunication' || lower === 'telecommunications' || lower === 'telecom') return UtilityType.Telecommunication;
  if (lower === 'irrigation') return UtilityType.Irrigation;
  if (lower === 'emergency' || lower === 'emergencies') return UtilityType.Emergency;
  return UtilityType.Electricity;
}

export function normalizeUtilityComponent(val: any): UtilityComponent | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && val >= 0 && val <= 12) {
    return val as UtilityComponent;
  }
  const str = String(val).trim();
  const num = Number(str);
  if (str !== '' && !isNaN(num) && num >= 0 && num <= 12) {
    return num as UtilityComponent;
  }
  const lower = str.toLowerCase().replace(/[\s_-]+/g, '');
  const map: Record<string, UtilityComponent> = {
    generator: UtilityComponent.Generator,
    solarpanel: UtilityComponent.SolarPanel,
    watertank: UtilityComponent.WaterTank,
    waterpump: UtilityComponent.WaterPump,
    watermeter: UtilityComponent.WaterMeter,
    gascylinder: UtilityComponent.GasCylinder,
    airconditioner: UtilityComponent.AirConditioner,
    heater: UtilityComponent.Heater,
    emergencynone: UtilityComponent.EmergencyNone,
    emergencymild: UtilityComponent.EmergencyMild,
    emergencysevere: UtilityComponent.EmergencySevere,
    emergencycritical: UtilityComponent.EmergencyCritical,
    swimmingpool: UtilityComponent.SwimmingPool,
  };
  return map[lower] ?? null;
}

export function isSwimmingPoolComponent(compVal: any, rawName?: string | null): boolean {
  if (normalizeUtilityComponent(compVal) === UtilityComponent.SwimmingPool) {
    return true;
  }
  const cleanRaw = String(rawName ?? (typeof compVal === 'string' ? compVal : '')).toLowerCase().replace(/[\s_-]+/g, '');
  if (cleanRaw === 'swimmingpool') return true;
  const label = getUtilityComponentLabel(compVal).toLowerCase().replace(/[\s_-]+/g, '');
  return label === 'swimmingpool';
}

export function getUtilityTypeLabel(typeVal: any): string {
  const normalized = normalizeUtilityType(typeVal);
  // Check if AppNamesDetailList has custom label
  try {
    const appNames = getStoredAppNamesList();
    const list = appNames?.utilityType || appNames?.UtilityType;
    if (Array.isArray(list)) {
      const match = list.find((item: any) => Number(item.id ?? item.Id) === normalized);
      if (match && (match.name || match.Name)) {
        return String(match.name || match.Name);
      }
    }
  } catch {
    // ignore
  }
  return UTILITY_TYPE_LABELS[normalized] || `Type ${normalized}`;
}

export function getUtilityComponentLabel(compVal: any): string {
  const normalized = normalizeUtilityComponent(compVal);
  if (normalized === null) return 'General';
  try {
    const appNames = getStoredAppNamesList();
    const groups = appNames?.utilityComponent || appNames?.UtilityComponent;
    if (Array.isArray(groups)) {
      for (const grp of groups) {
        const comps = grp?.components || grp?.Components || [];
        if (Array.isArray(comps)) {
          const match = comps.find((c: any) => Number(c.id ?? c.Id) === normalized);
          if (match && (match.name || match.Name)) {
            return String(match.name || match.Name);
          }
        }
      }
    }
  } catch {
    // ignore
  }
  return UTILITY_COMPONENT_LABELS[normalized] || `Component ${normalized}`;
}

export function getComponentsForUtilityType(typeVal: UtilityType): { id: UtilityComponent; name: string }[] {
  const normalizedType = normalizeUtilityType(typeVal);
  try {
    const appNames = getStoredAppNamesList();
    const groups = appNames?.utilityComponent || appNames?.UtilityComponent;
    if (Array.isArray(groups) && groups.length > 0) {
      const matchedGroup = groups.find((grp: any) => {
        const ut = grp?.utilityType || grp?.UtilityType;
        if (!ut) return false;
        const utId = Number(ut.id ?? ut.Id);
        const utName = String(ut.name ?? ut.Name ?? '');
        return utId === normalizedType || normalizeUtilityType(utName) === normalizedType;
      });
      const comps = matchedGroup?.components || matchedGroup?.Components;
      if (Array.isArray(comps) && comps.length > 0) {
        const mapped = comps
          .map((c: any) => {
            const compId = normalizeUtilityComponent(c.id ?? c.Id ?? c.name ?? c.Name);
            if (compId === null) return null;
            return {
              id: compId,
              name: String(c.name ?? c.Name ?? UTILITY_COMPONENT_LABELS[compId] ?? compId),
            };
          })
          .filter(Boolean) as { id: UtilityComponent; name: string }[];
        if (mapped.length > 0) return mapped;
      }
    }
  } catch {
    // fallback below
  }

  return (DEFAULT_COMPONENTS_BY_TYPE[normalizedType] || []).map((id) => ({
    id,
    name: UTILITY_COMPONENT_LABELS[id],
  }));
}

export function getUserRoleNormalized(): string {
  const userDetails = getUserDetails();
  if (!userDetails) return '';
  const direct = String(
    userDetails?.RoleName ||
    userDetails?.roleName ||
    userDetails?.role ||
    userDetails?.Role ||
    ''
  ).trim().toLowerCase();

  if (direct && isNaN(Number(direct))) {
    return direct;
  }

  // Fallback: map numeric role/roleId using stored app_names_list.Role
  const numericRoleId = Number(userDetails?.roleId ?? userDetails?.RoleId ?? (direct !== '' ? direct : NaN));
  if (!isNaN(numericRoleId)) {
    try {
      const appNames = getStoredAppNamesList();
      const roleList = appNames?.role || appNames?.Role;
      if (Array.isArray(roleList)) {
        const found = roleList.find((r: any) => Number(r.id ?? r.Id) === numericRoleId);
        if (found) {
          return String(found.name ?? found.Name ?? '').trim().toLowerCase();
        }
      }
    } catch {
      // ignore
    }
    if (numericRoleId === 1) return 'owner';
    if (numericRoleId === 2) return 'wife';
    if (numericRoleId === 3) return 'child';
    if (numericRoleId === 4) return 'relative';
    if (numericRoleId === 5) return 'visitor';
  }

  return direct;
}

export function isOwnerRole(): boolean {
  return getUserRoleNormalized() === 'owner';
}

export function getAllowedUtilityTypesForRole(): UtilityType[] {
  return [UtilityType.Emergency];
}

export function isUtilityVisibleForRole(typeVal: any): boolean {
  return normalizeUtilityType(typeVal) === UtilityType.Emergency;
}

const toNullableNum = (val: any): number | null => {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return isNaN(n) ? null : n;
};

export function mapRawUtility(raw: any, fallbackIndex: number = 0): UtilityData {
  const id = Number(raw?.id ?? raw?.Id ?? fallbackIndex + 1);
  const utilityType = normalizeUtilityType(raw?.utilityType ?? raw?.UtilityType);
  const rawComp = raw?.utilityComponent ?? raw?.UtilityComponent;
  const utilityComponent = normalizeUtilityComponent(rawComp);
  const rawCompName =
    raw?.utilityComponentName ??
    raw?.UtilityComponentName ??
    (typeof rawComp === 'string' && isNaN(Number(rawComp)) ? rawComp : null);
  const rawActions = raw?.actionIds ?? raw?.ActionIds;

  return {
    id,
    personId: toNullableNum(raw?.personId ?? raw?.PersonId) ?? undefined,
    utilityName: String(raw?.utilityName ?? raw?.UtilityName ?? `Utility #${id}`),
    utilityId: String(raw?.utilityId ?? raw?.UtilityId ?? ''),
    utilityType,
    utilityComponent,
    utilityComponentName: rawCompName ? String(rawCompName) : null,
    isActive: Boolean(raw?.isActive ?? raw?.IsActive ?? false),
    timeOut: toNullableNum(raw?.timeOut ?? raw?.TimeOut),
    currentLevel: toNullableNum(raw?.currentLevel ?? raw?.CurrentLevel),
    voltageLevel: toNullableNum(raw?.voltageLevel ?? raw?.VoltageLevel),
    powerConsumption: toNullableNum(raw?.powerConsumption ?? raw?.PowerConsumption),
    powerConsumptionToday: toNullableNum(raw?.powerConsumptionToday ?? raw?.PowerConsumptionToday),
    actionIds: Array.isArray(rawActions) ? rawActions.map((a: any) => Number(a)).filter((n: number) => !isNaN(n)) : [],
    currentWaterLevel: toNullableNum(raw?.currentWaterLevel ?? raw?.CurrentWaterLevel),
    maxWaterLevel: toNullableNum(raw?.maxWaterLevel ?? raw?.MaxWaterLevel),
    minWaterLevel: toNullableNum(raw?.minWaterLevel ?? raw?.MinWaterLevel),
    createdBy: raw?.createdBy ?? raw?.CreatedBy,
    createdByName: raw?.createdByName ?? raw?.CreatedByName,
    createdOn: raw?.createdOn ?? raw?.CreatedOn,
    lastModifiedBy: raw?.lastModifiedBy ?? raw?.LastModifiedBy,
    lastModifiedByName: raw?.lastModifiedByName ?? raw?.LastModifiedByName,
    lastModifiedOn: raw?.lastModifiedOn ?? raw?.LastModifiedOn,
    isDeleted: Boolean(raw?.isDeleted ?? raw?.IsDeleted ?? false),
    isHidden: Boolean(raw?.isHidden ?? raw?.IsHidden ?? false),
  };
}

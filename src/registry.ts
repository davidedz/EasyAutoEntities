import type { AreaRegistryEntry, DeviceRegistryEntry, Hass, HassEntity, LabelRegistryEntry } from "./types";

/** An entity with everything the rules need, already resolved from the registries. */
export interface EntityInfo {
  id: string;
  domain: string;
  name: string;
  state: HassEntity;
  device?: DeviceRegistryEntry;
  area?: AreaRegistryEntry;
  floorId?: string;
  /** Labels set on the entity itself or on its device. */
  labels: string[];
  integration?: string;
  category?: string;
  hidden: boolean;
  registered: boolean;
}

export const domainOf = (entityId: string): string => entityId.split(".", 1)[0];

export const deviceName = (device: DeviceRegistryEntry): string =>
  device.name_by_user || device.name || device.id;

export function resolveEntity(hass: Hass, id: string): EntityInfo | undefined {
  const state = hass.states[id];
  if (!state) return undefined;
  const entry = hass.entities?.[id];
  const device = entry?.device_id ? hass.devices?.[entry.device_id] : undefined;
  // The area chosen on the entity wins over the one inherited from its device.
  const areaId = entry?.area_id || device?.area_id;
  const area = areaId ? hass.areas?.[areaId] : undefined;
  return {
    id,
    domain: domainOf(id),
    name: String(state.attributes.friendly_name ?? entry?.name ?? id),
    state,
    device,
    area,
    floorId: area?.floor_id ?? undefined,
    labels: [...new Set([...(entry?.labels ?? []), ...(device?.labels ?? [])])],
    integration: entry?.platform,
    category: entry?.entity_category ?? undefined,
    hidden: entry?.hidden ?? false,
    registered: entry !== undefined,
  };
}

let labelCache: Promise<LabelRegistryEntry[]> | undefined;

/** Label names are not part of `hass`, so they are fetched once and shared by all cards. */
export function fetchLabels(hass: Hass, refresh = false): Promise<LabelRegistryEntry[]> {
  if (!labelCache || refresh) {
    labelCache = hass
      .callWS<LabelRegistryEntry[]>({ type: "config/label_registry/list" })
      .catch(() => {
        labelCache = undefined;
        return [];
      });
  }
  return labelCache;
}

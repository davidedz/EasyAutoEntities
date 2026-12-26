/** The small part of Home Assistant's `hass` object that this card relies on. */
export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed: string;
  last_updated: string;
}

export interface EntityRegistryEntry {
  entity_id: string;
  name?: string | null;
  icon?: string | null;
  device_id?: string | null;
  area_id?: string | null;
  labels?: string[];
  hidden?: boolean;
  entity_category?: "config" | "diagnostic" | null;
  platform?: string;
}

export interface DeviceRegistryEntry {
  id: string;
  name?: string | null;
  name_by_user?: string | null;
  area_id?: string | null;
  labels?: string[];
  manufacturer?: string | null;
  model?: string | null;
}

export interface AreaRegistryEntry {
  area_id: string;
  name: string;
  icon?: string | null;
  floor_id?: string | null;
}

export interface FloorRegistryEntry {
  floor_id: string;
  name: string;
  icon?: string | null;
  level?: number | null;
}

export interface LabelRegistryEntry {
  label_id: string;
  name: string;
  icon?: string | null;
}

export interface Hass {
  states: Record<string, HassEntity>;
  entities: Record<string, EntityRegistryEntry>;
  devices: Record<string, DeviceRegistryEntry>;
  areas: Record<string, AreaRegistryEntry>;
  floors: Record<string, FloorRegistryEntry>;
  language?: string;
  locale?: { language: string };
  user?: { is_admin: boolean };
  localize(key: string, values?: Record<string, unknown>): string;
  formatEntityState?(entity: HassEntity): string;
  callWS<T>(msg: Record<string, unknown>): Promise<T>;
  callService(domain: string, service: string, data?: object, target?: object): Promise<unknown>;
}

export interface LovelaceCard extends HTMLElement {
  hass?: Hass;
  preview?: boolean;
  setConfig(config: CardConfig): void;
  getCardSize?(): number | Promise<number>;
}

export interface CardConfig {
  type: string;
  [key: string]: unknown;
}

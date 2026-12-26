import type { Hass, HassEntity } from "../src/types";

const OLD = "2026-01-01T00:00:00Z";

export function entity(id: string, state = "on", attributes: Record<string, unknown> = {}, changed = OLD): HassEntity {
  return { entity_id: id, state, attributes, last_changed: changed, last_updated: changed };
}

export function makeHass(entities: HassEntity[], registry: Partial<Hass> = {}): Hass {
  return {
    states: Object.fromEntries(entities.map((e) => [e.entity_id, e])),
    entities: {},
    devices: {},
    areas: {},
    floors: {},
    localize: () => "",
    callWS: async () => [] as any,
    callService: async () => undefined,
    ...registry,
  };
}

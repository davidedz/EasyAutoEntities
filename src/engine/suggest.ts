import type { EasyEntitiesConfig, RuleGroup } from "../config";
import { resolveEntity, type EntityInfo } from "../registry";
import type { Hass } from "../types";
import { isComplete, matchGroup, readAttribute } from "./rules";

const unique = (values: string[]): string[] =>
  [...new Set(values)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

/** Entities matched by the other rules of the group, so suggestions fit what is being built. */
export function candidates(
  all: EntityInfo[],
  group: RuleGroup,
  ruleIndex: number,
  now = Date.now()
): EntityInfo[] {
  const others = group.rules.filter((rule, i) => i !== ruleIndex && isComplete(rule));
  return others.length ? all.filter((e) => matchGroup({ rules: others }, e, now)) : all;
}

export const allEntities = (hass: Hass): EntityInfo[] =>
  Object.keys(hass.states).map((id) => resolveEntity(hass, id)!);

/** The entity that can do the most, so that an editor showing it as an example offers every option. */
export function bestSample(ids: string[], hass: Hass): string | undefined {
  const score = (id: string): number => {
    const { supported_color_modes: modes, supported_features } = hass.states[id]?.attributes ?? {};
    const colors = Array.isArray(modes) ? modes.filter((mode) => mode !== "onoff").length : 0;
    const flags = Number(supported_features ?? 0).toString(2).replace(/0/g, "").length;
    return colors + flags;
  };
  let best = ids[0];
  for (const id of ids) if (score(id) > score(best)) best = id;
  return best;
}

export const attributeNames = (entities: EntityInfo[]): string[] =>
  unique(entities.flatMap((e) => Object.keys(e.state.attributes)));

export const attributeValues = (entities: EntityInfo[], name: string): string[] =>
  unique(
    entities.flatMap((e) => {
      const { value } = readAttribute(e.state.attributes, name);
      const list = Array.isArray(value) ? value : [value];
      return list.filter((v) => v !== undefined && v !== null && typeof v !== "object").map(String);
    })
  ).slice(0, 200);

export function listValues(entities: EntityInfo[], type: string): string[] {
  const read = (e: EntityInfo): string | undefined => {
    switch (type) {
      case "domain":
        return e.domain;
      case "integration":
        return e.integration;
      case "device_class":
        return e.state.attributes.device_class as string | undefined;
      case "state":
        return e.state.state;
      default:
        return undefined;
    }
  };
  return unique(entities.map(read).filter((v): v is string => !!v)).slice(0, 200);
}

const isPlain = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isBlank = (v: unknown): boolean =>
  v === undefined ||
  v === "" ||
  (Array.isArray(v) && v.length === 0) ||
  (isPlain(v) && Object.keys(v).length === 0);

const dropBlank = (o: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => !isBlank(v)));

/** Keeps the saved YAML short. Rules and cards are left exactly as they are. */
export function prune(config: EasyEntitiesConfig): EasyEntitiesConfig {
  const c: Record<string, any> = { ...config };
  if (isPlain(c.group)) c.group = { ...c.group, header: dropBlank((c.group.header as any) ?? {}) };
  if (isPlain(c.overrides)) {
    c.overrides = Object.fromEntries(
      Object.entries(c.overrides).map(([id, o]) => [id, dropBlank((o as any) ?? {})])
    );
  }
  for (const key of ["exclude", "group", "display", "overrides", "sort", "toolbar", "empty"]) {
    if (isPlain(c[key])) c[key] = dropBlank(c[key]);
  }
  return dropBlank(c) as EasyEntitiesConfig;
}

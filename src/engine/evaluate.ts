import { GLOBAL_HIDE_LABEL, type EasyEntitiesConfig, type RuleGroup } from "../config";
import { deviceName, resolveEntity, type EntityInfo } from "../registry";
import type { Hass } from "../types";
import { matchGroup, readAttribute, toNumber } from "./rules";

export type ExcludeReason =
  | { kind: "global" }
  | { kind: "entity" }
  | { kind: "device" }
  | { kind: "rule"; index: number };

export type LabelNames = Record<string, { name: string; icon?: string | null }>;

export interface EntityGroup {
  /** Registry id or domain; empty for entities that belong to no group. */
  key: string;
  name: string;
  icon?: string;
  hidden: boolean;
  items: EntityInfo[];
}

export interface Evaluation {
  /** `state` inside each item is from when the list was computed; read `hass.states` for live values. */
  items: EntityInfo[];
  excluded: { info: EntityInfo; reason: ExcludeReason }[];
  groups: EntityGroup[];
}

const mentionsCategory = (group: RuleGroup): boolean =>
  group.rules.some((r) => r.type === "entity_category" && !r.negate);

function isIncluded(e: EntityInfo, config: EasyEntitiesConfig, now: number): boolean {
  if (config.entities?.includes(e.id)) return true;
  if (e.hidden && !config.show_hidden) return false;
  return (config.include ?? []).some(
    (group) =>
      // Asking for a category explicitly is enough to see it.
      (!e.category || config.show_categories || mentionsCategory(group)) && matchGroup(group, e, now)
  );
}

export function excludeReason(
  e: EntityInfo,
  config: EasyEntitiesConfig,
  now: number
): ExcludeReason | undefined {
  if (!config.ignore_global_exclude && e.labels.includes(GLOBAL_HIDE_LABEL)) return { kind: "global" };
  if (config.exclude?.entities?.includes(e.id)) return { kind: "entity" };
  if (e.device && config.exclude?.devices?.includes(e.device.id)) return { kind: "device" };
  const index = (config.exclude?.groups ?? []).findIndex((group) => matchGroup(group, e, now));
  return index >= 0 ? { kind: "rule", index } : undefined;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

const displayName = (e: EntityInfo, config: EasyEntitiesConfig): string =>
  config.overrides?.[e.id]?.name || e.name;

function compareValues(a: unknown, b: unknown): number {
  const missingA = a === undefined || a === null;
  const missingB = b === undefined || b === null;
  if (missingA || missingB) return 0;
  const na = toNumber(a);
  const nb = toNumber(b);
  if (na !== undefined && nb !== undefined) return na - nb;
  return collator.compare(String(a), String(b));
}

export function sortEntities(items: EntityInfo[], config: EasyEntitiesConfig): EntityInfo[] {
  const by = config.sort?.by ?? "name";
  const direction = config.sort?.reverse ? -1 : 1;
  const value = (e: EntityInfo): unknown => {
    switch (by) {
      case "entity_id":
        return e.id;
      case "domain":
        return e.domain;
      case "state":
        return e.state.state;
      case "attribute":
        return readAttribute(e.state.attributes, config.sort?.attribute ?? "").value ?? undefined;
      default:
        return displayName(e, config);
    }
  };
  const pinned = (e: EntityInfo): number => (config.overrides?.[e.id]?.pinned ? 0 : 1);
  return [...items].sort((a, b) => {
    const pin = pinned(a) - pinned(b);
    if (pin || by === "none") return pin;
    if (by === "last_changed") {
      const diff = Date.parse(b.state.last_changed) - Date.parse(a.state.last_changed);
      return diff * direction || collator.compare(a.id, b.id);
    }
    const va = value(a);
    const vb = value(b);
    // Entities without the value stay at the end whatever the direction.
    const missing = Number(va === undefined) - Number(vb === undefined);
    return (
      missing ||
      compareValues(va, vb) * direction ||
      collator.compare(displayName(a, config), displayName(b, config))
    );
  });
}

export function groupEntities(
  items: EntityInfo[],
  config: EasyEntitiesConfig,
  hass: Hass,
  labelNames: LabelNames = {}
): EntityGroup[] {
  const by = config.group?.by ?? "none";
  if (by === "none") return items.length ? [{ key: "", name: "", hidden: false, items }] : [];

  const groups = new Map<string, EntityGroup>();
  const add = (key: string, name: string, icon: string | null | undefined, e: EntityInfo): void => {
    let group = groups.get(key);
    if (!group) {
      const hidden = key
        ? (config.group?.hidden?.includes(key) ?? false)
        : config.group?.show_ungrouped === false;
      group = { key, name, icon: icon ?? undefined, hidden, items: [] };
      groups.set(key, group);
    }
    group.items.push(e);
  };

  for (const e of items) {
    if (by === "area" && e.area) add(e.area.area_id, e.area.name, e.area.icon, e);
    else if (by === "floor" && e.floorId) {
      const floor = hass.floors?.[e.floorId];
      add(e.floorId, floor?.name ?? e.floorId, floor?.icon, e);
    } else if (by === "domain") {
      add(e.domain, hass.localize(`component.${e.domain}.title`) || e.domain, undefined, e);
    } else if (by === "device" && e.device) add(e.device.id, deviceName(e.device), undefined, e);
    else if (by === "label" && e.labels.some((l) => l !== GLOBAL_HIDE_LABEL)) {
      for (const label of e.labels) {
        if (label === GLOBAL_HIDE_LABEL) continue;
        add(label, labelNames[label]?.name ?? label, labelNames[label]?.icon, e);
      }
    } else add("", "", undefined, e);
  }

  const order = config.group?.order ?? [];
  const rank = (g: EntityGroup): number => {
    if (!g.key) return Number.MAX_SAFE_INTEGER;
    const i = order.indexOf(g.key);
    return i < 0 ? order.length : i;
  };
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || collator.compare(a.name, b.name));
}

export function evaluate(
  hass: Hass,
  config: EasyEntitiesConfig,
  now = Date.now(),
  labelNames: LabelNames = {}
): Evaluation {
  const matched: EntityInfo[] = [];
  const excluded: Evaluation["excluded"] = [];
  for (const id of Object.keys(hass.states)) {
    const info = resolveEntity(hass, id)!;
    if (!isIncluded(info, config, now)) continue;
    const reason = excludeReason(info, config, now);
    if (reason) excluded.push({ info, reason });
    else matched.push(info);
  }
  if (config.sort?.by === "none" && config.entities?.length) {
    // Without sorting, entities added by hand keep the order in which they were written.
    const position = (e: EntityInfo): number => {
      const i = config.entities!.indexOf(e.id);
      return i < 0 ? config.entities!.length : i;
    };
    matched.sort((a, b) => position(a) - position(b));
  }
  let items = sortEntities(matched, config);
  if (config.limit && config.limit > 0) items = items.slice(0, config.limit);
  return { items, excluded, groups: groupEntities(items, config, hass, labelNames) };
}

import type { CardConfig } from "./types";

export const CARD_TYPE = "easy-entities-card";
/** Entities (or devices) with this Home Assistant label disappear from every card. */
export const GLOBAL_HIDE_LABEL = "easy_entities_hide";

export const LIST_RULES = [
  "domain",
  "area",
  "floor",
  "label",
  "device",
  "integration",
  "device_class",
  "entity_category",
  "entity_id",
  "name",
] as const;
export type ListRuleType = (typeof LIST_RULES)[number];

export const VALUE_OPS = ["eq", "in", "contains", "matches", "gt", "gte", "lt", "lte"] as const;
export const ATTRIBUTE_OPS = ["exists", "has_value", ...VALUE_OPS] as const;
export type ValueOp = (typeof VALUE_OPS)[number];
export type AttributeOp = (typeof ATTRIBUTE_OPS)[number];

export interface ListRule {
  type: ListRuleType;
  value?: string | string[];
  negate?: boolean;
}
export interface StateRule {
  type: "state";
  op?: ValueOp;
  value?: unknown;
  negate?: boolean;
}
export interface AttributeRule {
  type: "attribute";
  name?: string;
  op?: AttributeOp;
  value?: unknown;
  negate?: boolean;
}
/** Matches entities whose state changed less than `minutes` ago. */
export interface LastChangedRule {
  type: "last_changed";
  minutes?: number;
  negate?: boolean;
}
export type Rule = ListRule | StateRule | AttributeRule | LastChangedRule;
export type RuleType = Rule["type"];
export const RULE_TYPES: RuleType[] = [...LIST_RULES, "state", "attribute", "last_changed"];

export interface RuleGroup {
  rules: Rule[];
}

export const GROUP_BY = ["none", "area", "floor", "domain", "label", "device"] as const;
export type GroupBy = (typeof GROUP_BY)[number];

export const SORT_BY = [
  "name",
  "entity_id",
  "domain",
  "state",
  "attribute",
  "last_changed",
  "none",
] as const;
export type SortBy = (typeof SORT_BY)[number];

export interface Override {
  name?: string;
  icon?: string;
  card?: CardConfig;
  pinned?: boolean;
}

export interface EasyEntitiesConfig extends CardConfig {
  title?: string;
  include?: RuleGroup[];
  entities?: string[];
  exclude?: { entities?: string[]; devices?: string[]; groups?: RuleGroup[] };
  show_hidden?: boolean;
  show_categories?: boolean;
  ignore_global_exclude?: boolean;
  group?: {
    by?: GroupBy;
    order?: string[];
    hidden?: string[];
    show_ungrouped?: boolean;
    header?: {
      show?: boolean;
      count?: boolean;
      turn_off?: boolean;
      turn_off_domains?: string[];
      confirm?: boolean;
      collapsible?: boolean;
      collapsed?: boolean;
    };
  };
  display?: {
    mode?: "each" | "list";
    card?: CardConfig;
    card_param?: string;
    /** List mode: options given to every entity of the list, such as `tap_action`. */
    row?: Record<string, unknown>;
    by_domain?: Record<string, CardConfig>;
    columns?: number;
  };
  overrides?: Record<string, Override>;
  sort?: { by?: SortBy; attribute?: string; reverse?: boolean };
  limit?: number;
  toolbar?: { search?: boolean; quick_filters?: boolean };
  empty?: { mode?: "message" | "hide" | "card"; text?: string; card?: CardConfig };
}

/** Domains the "turn off" button may ever touch. Locks, alarms and covers are left out on purpose. */
export const TURN_OFF_ALLOWED = [
  "light",
  "switch",
  "fan",
  "input_boolean",
  "media_player",
  "humidifier",
  "climate",
  "siren",
];
export const TURN_OFF_DEFAULT = ["light", "switch", "fan"];

export const DEFAULT_CARD: Record<"each" | "list", CardConfig> = {
  each: { type: "tile" },
  list: { type: "entities" },
};

const fail = (path: string, message: string): never => {
  throw new Error(`${path}: ${message}`);
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function checkList(path: string, v: unknown): void {
  if (v === undefined || v === null) return;
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) fail(path, "must be a list of texts");
}

function checkEnum(path: string, v: unknown, allowed: readonly string[]): void {
  if (v === undefined || v === null) return;
  if (!allowed.includes(v as string)) fail(path, `"${String(v)}" is not one of ${allowed.join(", ")}`);
}

function checkObject(path: string, v: unknown): void {
  if (v === undefined || v === null) return;
  if (!isObject(v)) fail(path, "must be an object");
}

function checkCard(path: string, v: unknown): void {
  if (v === undefined || v === null) return;
  if (!isObject(v) || typeof v.type !== "string") fail(path, 'must be a card with a "type"');
}

function checkGroups(path: string, v: unknown): void {
  if (v === undefined || v === null) return;
  if (!Array.isArray(v)) return fail(path, "must be a list");
  v.forEach((group, i) => {
    const p = `${path}[${i}]`;
    if (!isObject(group) || !Array.isArray(group.rules)) return fail(p, 'must contain a "rules" list');
    group.rules.forEach((rule: unknown, j: number) => {
      const rp = `${p}.rules[${j}]`;
      if (!isObject(rule)) return fail(rp, "must be an object");
      if (rule.type === undefined) fail(rp, 'is missing "type"');
      checkEnum(`${rp}.type`, rule.type, RULE_TYPES);
      if (rule.type === "attribute") checkEnum(`${rp}.op`, rule.op, ATTRIBUTE_OPS);
      if (rule.type === "state") checkEnum(`${rp}.op`, rule.op, VALUE_OPS);
    });
  });
}

/** Throws a readable error when the configuration cannot be used. */
export function validateConfig(config: unknown): asserts config is EasyEntitiesConfig {
  if (!isObject(config)) return fail("config", "is missing");
  const c = config as Record<string, any>;
  for (const key of ["exclude", "group", "display", "overrides", "sort", "toolbar", "empty"]) {
    checkObject(key, c[key]);
  }
  checkGroups("include", c.include);
  checkList("entities", c.entities);
  checkGroups("exclude.groups", c.exclude?.groups);
  checkList("exclude.entities", c.exclude?.entities);
  checkList("exclude.devices", c.exclude?.devices);
  checkEnum("group.by", c.group?.by, GROUP_BY);
  checkList("group.order", c.group?.order);
  checkList("group.hidden", c.group?.hidden);
  checkObject("group.header", c.group?.header);
  checkList("group.header.turn_off_domains", c.group?.header?.turn_off_domains);
  checkEnum("display.mode", c.display?.mode, ["each", "list"]);
  checkCard("display.card", c.display?.card);
  checkObject("display.by_domain", c.display?.by_domain);
  checkObject("display.row", c.display?.row);
  for (const [domain, card] of Object.entries(c.display?.by_domain ?? {})) {
    checkCard(`display.by_domain.${domain}`, card);
  }
  for (const [id, override] of Object.entries(c.overrides ?? {})) {
    checkObject(`overrides.${id}`, override);
    checkCard(`overrides.${id}.card`, (override as Override | null)?.card);
  }
  checkEnum("sort.by", c.sort?.by, SORT_BY);
  checkEnum("empty.mode", c.empty?.mode, ["message", "hide", "card"]);
  checkCard("empty.card", c.empty?.card);
}

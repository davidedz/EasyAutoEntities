import type { AttributeRule, Rule, RuleGroup, StateRule } from "../config";
import type { EntityInfo } from "../registry";

/** Reads `name` from the attributes; `a.b` and `list.0` step into nested values. */
export function readAttribute(
  attributes: Record<string, unknown>,
  name: string
): { exists: boolean; value?: unknown } {
  if (Object.prototype.hasOwnProperty.call(attributes, name)) {
    return { exists: true, value: attributes[name] };
  }
  let current: unknown = attributes;
  for (const part of name.split(".")) {
    if (typeof current !== "object" || current === null) return { exists: false };
    if (!Object.prototype.hasOwnProperty.call(current, part)) return { exists: false };
    current = (current as Record<string, unknown>)[part];
  }
  return { exists: true, value: current };
}

export const isEmptyValue = (v: unknown): boolean =>
  v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

const text = (v: unknown): string =>
  (typeof v === "object" && v !== null ? JSON.stringify(v) : String(v)).trim().toLowerCase();

/** Numbers only: null, booleans and empty texts must not silently become 0 or 1. */
export function toNumber(v: unknown): number | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v !== "string" || v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

const globCache = new Map<string, RegExp>();
export function glob(pattern: string): RegExp {
  let re = globCache.get(pattern);
  if (!re) {
    const source = pattern
      .trim()
      .split("*")
      .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*");
    re = new RegExp(`^${source}$`, "is");
    globCache.set(pattern, re);
  }
  return re;
}

const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : isEmptyValue(v) ? [] : [v]);

function compare(actual: unknown, op: string, expected: unknown): boolean {
  if (actual === undefined || actual === null) return false;
  switch (op) {
    case "eq":
      return text(actual) === text(expected);
    case "in": {
      const wanted = asList(expected).map(text);
      return (Array.isArray(actual) ? actual : [actual]).some((v) => wanted.includes(text(v)));
    }
    case "contains":
      return Array.isArray(actual)
        ? actual.some((v) => text(v) === text(expected))
        : text(actual).includes(text(expected));
    case "matches":
      return (Array.isArray(actual) ? actual : [actual]).some((v) =>
        glob(String(expected)).test(typeof v === "object" ? JSON.stringify(v) : String(v))
      );
    default: {
      const a = toNumber(actual);
      const b = toNumber(expected);
      if (a === undefined || b === undefined) return false;
      if (op === "gt") return a > b;
      if (op === "gte") return a >= b;
      if (op === "lt") return a < b;
      return a <= b;
    }
  }
}

/** A rule still being filled in from the editor. It is skipped rather than matching everything. */
export function isComplete(rule: Rule): boolean {
  switch (rule.type) {
    case "attribute":
      if (!rule.name) return false;
      return ["exists", "has_value"].includes(rule.op ?? "exists") || !isEmptyValue(rule.value);
    case "last_changed":
      return toNumber(rule.minutes) !== undefined;
    default:
      return !isEmptyValue(rule.value);
  }
}

function matchPositive(rule: Rule, e: EntityInfo, now: number): boolean {
  switch (rule.type) {
    case "state": {
      const r = rule as StateRule;
      return compare(e.state.state, r.op ?? "in", r.value);
    }
    case "attribute": {
      const r = rule as AttributeRule;
      const { exists, value } = readAttribute(e.state.attributes, r.name!);
      const op = r.op ?? "exists";
      if (op === "exists") return exists;
      if (op === "has_value") return exists && !isEmptyValue(value);
      return exists && compare(value, op, r.value);
    }
    case "last_changed":
      return now - Date.parse(e.state.last_changed) < toNumber(rule.minutes)! * 60_000;
    default: {
      const wanted = asList(rule.value).map(String);
      switch (rule.type) {
        case "domain":
          return wanted.includes(e.domain);
        case "area":
          return e.area !== undefined && wanted.includes(e.area.area_id);
        case "floor":
          return e.floorId !== undefined && wanted.includes(e.floorId);
        case "label":
          return e.labels.some((l) => wanted.includes(l));
        case "device":
          return e.device !== undefined && wanted.includes(e.device.id);
        case "integration":
          return e.integration !== undefined && wanted.includes(e.integration);
        case "device_class":
          return wanted.includes(String(e.state.attributes.device_class ?? ""));
        case "entity_category":
          return e.category !== undefined && wanted.includes(e.category);
        case "entity_id":
          return wanted.some((p) => glob(p).test(e.id));
        case "name":
          return wanted.some((p) => glob(p).test(e.name));
        default:
          return false;
      }
    }
  }
}

export const matchRule = (rule: Rule, e: EntityInfo, now: number): boolean =>
  matchPositive(rule, e, now) !== (rule.negate === true);

/** Every complete rule must match. A group with nothing complete matches no entity. */
export function matchGroup(group: RuleGroup, e: EntityInfo, now: number): boolean {
  const rules = group.rules.filter(isComplete);
  return rules.length > 0 && rules.every((rule) => matchRule(rule, e, now));
}

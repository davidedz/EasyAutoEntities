import { describe, expect, it } from "vitest";
import type { Rule } from "../src/config";
import { matchGroup, matchRule } from "../src/engine/rules";
import { resolveEntity } from "../src/registry";
import { entity, makeHass } from "./helpers";

const NOW = Date.parse("2026-01-01T01:00:00Z");
const hass = makeHass(
  [
    entity("light.sofa", "on", {
      friendly_name: "Luce Divano",
      brightness: null,
      level: 42,
      text_level: "7",
      modes: ["hs", "xy"],
      empty: [],
      flag: true,
      nested: { deep: { value: "Yes" } },
      "dotted.key": 1,
      device_class: "lamp",
    }),
  ],
  {
    entities: {
      "light.sofa": { entity_id: "light.sofa", device_id: "dev1", labels: ["own"], platform: "hue", entity_category: "config" },
    },
    devices: { dev1: { id: "dev1", name: "Lamp", area_id: "living", labels: ["from_device"] } },
    areas: { living: { area_id: "living", name: "Living", floor_id: "ground" } },
    floors: { ground: { floor_id: "ground", name: "Ground" } },
  }
);
const sofa = resolveEntity(hass, "light.sofa")!;

const matching: Rule[] = [
  { type: "domain", value: ["switch", "light"] },
  { type: "domain", value: "light" },
  { type: "area", value: ["living"] },
  { type: "floor", value: ["ground"] },
  { type: "label", value: ["own"] },
  { type: "label", value: ["from_device"] },
  { type: "device", value: ["dev1"] },
  { type: "integration", value: ["hue"] },
  { type: "device_class", value: ["lamp"] },
  { type: "entity_category", value: ["config"] },
  { type: "entity_id", value: "light.*" },
  { type: "name", value: "*divano" },
  { type: "state", value: ["on", "off"] },
  { type: "state", op: "eq", value: "on" },
  { type: "last_changed", minutes: 61 },
  { type: "attribute", name: "brightness", op: "exists" },
  { type: "attribute", name: "level", op: "has_value" },
  { type: "attribute", name: "level", op: "eq", value: "42" },
  { type: "attribute", name: "level", op: "gt", value: 41 },
  { type: "attribute", name: "level", op: "gte", value: 42 },
  { type: "attribute", name: "level", op: "lt", value: 43 },
  { type: "attribute", name: "level", op: "lte", value: 42 },
  { type: "attribute", name: "text_level", op: "gt", value: "6.5" },
  { type: "attribute", name: "modes", op: "contains", value: "xy" },
  { type: "attribute", name: "modes", op: "in", value: ["rgb", "hs"] },
  { type: "attribute", name: "modes.1", op: "eq", value: "xy" },
  { type: "attribute", name: "flag", op: "eq", value: true },
  { type: "attribute", name: "flag", op: "eq", value: "true" },
  { type: "attribute", name: "nested.deep.value", op: "eq", value: "yes" },
  { type: "attribute", name: "dotted.key", op: "eq", value: 1 },
  { type: "attribute", name: "friendly_name", op: "contains", value: "divano" },
  { type: "attribute", name: "friendly_name", op: "matches", value: "luce*" },
];
const notMatching: Rule[] = [
  { type: "domain", value: ["switch"] },
  { type: "area", value: ["kitchen"] },
  { type: "floor", value: ["first"] },
  { type: "label", value: ["other"] },
  { type: "device", value: ["dev2"] },
  { type: "integration", value: ["zha"] },
  { type: "device_class", value: ["motion"] },
  { type: "entity_category", value: ["diagnostic"] },
  { type: "entity_id", value: "sofa" },
  { type: "name", value: "Luce" },
  { type: "state", value: ["off"] },
  { type: "state", op: "gt", value: 1 },
  { type: "last_changed", minutes: 59 },
  { type: "attribute", name: "missing", op: "exists" },
  { type: "attribute", name: "nested.other", op: "exists" },
  { type: "attribute", name: "brightness", op: "has_value" },
  { type: "attribute", name: "empty", op: "has_value" },
  { type: "attribute", name: "brightness", op: "lt", value: 10 },
  { type: "attribute", name: "flag", op: "gt", value: 0 },
  { type: "attribute", name: "missing", op: "eq", value: "x" },
  { type: "attribute", name: "modes", op: "contains", value: "x" },
];

describe("rules", () => {
  it.each(matching)("matches %j, and its negation does not", (rule) => {
    expect(matchRule(rule, sofa, NOW)).toBe(true);
    expect(matchRule({ ...rule, negate: true }, sofa, NOW)).toBe(false);
  });
  it.each(notMatching)("does not match %j, but its negation does", (rule) => {
    expect(matchRule(rule, sofa, NOW)).toBe(false);
    expect(matchRule({ ...rule, negate: true }, sofa, NOW)).toBe(true);
  });
  it("treats special characters in patterns literally", () => {
    expect(matchRule({ type: "entity_id", value: "light?sofa" }, sofa, NOW)).toBe(false);
  });
  it("matches nothing while a group has no complete rule", () => {
    expect(matchGroup({ rules: [] }, sofa, NOW)).toBe(false);
    expect(matchGroup({ rules: [{ type: "domain" }] }, sofa, NOW)).toBe(false);
    expect(matchGroup({ rules: [{ type: "area", value: [], negate: true }] }, sofa, NOW)).toBe(false);
    expect(matchGroup({ rules: [{ type: "attribute", name: "level", op: "eq" }] }, sofa, NOW)).toBe(false);
  });
  it("skips an incomplete rule and applies the others", () => {
    expect(matchGroup({ rules: [{ type: "domain", value: "light" }, { type: "area" }] }, sofa, NOW)).toBe(true);
  });
});

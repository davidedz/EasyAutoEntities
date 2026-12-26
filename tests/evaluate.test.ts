import { describe, expect, it } from "vitest";
import { validateConfig, type EasyEntitiesConfig } from "../src/config";
import { cardForEntity, cardForList } from "../src/engine/cards";
import { supportsFeature } from "../src/engine/features";
import { bestSample } from "../src/engine/suggest";
import { evaluate } from "../src/engine/evaluate";
import { Tracker } from "../src/engine/tracker";
import { entity, makeHass } from "./helpers";

const hass = makeHass(
  [
    entity("light.a", "on", { friendly_name: "Lamp 10", entity_id: ["light.b"] }),
    entity("light.b", "off", { friendly_name: "Lamp 2", power: 5 }),
    entity("light.c", "off", { friendly_name: "Attic", power: 100 }),
    entity("switch.d", "on", { friendly_name: "Plug" }),
    entity("sensor.diag", "3", { friendly_name: "Diag" }),
    entity("sensor.hidden", "3", { friendly_name: "Hidden" }),
    entity("lock.door", "locked", { friendly_name: "Door" }),
  ],
  {
    entities: {
      "light.a": { entity_id: "light.a", device_id: "dev", area_id: "kitchen" },
      "light.b": { entity_id: "light.b", device_id: "dev" },
      "light.c": { entity_id: "light.c", labels: ["x", "y"] },
      "switch.d": { entity_id: "switch.d", labels: ["easy_entities_hide"] },
      "sensor.diag": { entity_id: "sensor.diag", entity_category: "diagnostic" },
      "sensor.hidden": { entity_id: "sensor.hidden", hidden: true },
    },
    devices: { dev: { id: "dev", name: "Dev", area_id: "living" } },
    areas: {
      living: { area_id: "living", name: "Living" },
      kitchen: { area_id: "kitchen", name: "Kitchen" },
    },
  }
);
const cfg = (c: Partial<EasyEntitiesConfig>): EasyEntitiesConfig => ({ type: "custom:easy-entities-card", ...c });
const LIGHTS = [{ rules: [{ type: "domain" as const, value: ["light"] }] }];
const ALL = [{ rules: [{ type: "entity_id" as const, value: "*" }] }];
const ids = (c: Partial<EasyEntitiesConfig>, h = hass) => evaluate(h, cfg(c)).items.map((e) => e.id);

describe("include and exclude", () => {
  it("combines groups with OR and rules with AND", () => {
    expect(
      ids({
        include: [
          { rules: [{ type: "domain", value: "light" }, { type: "state", value: "on" }] },
          { rules: [{ type: "domain", value: "lock" }] },
        ],
      })
    ).toEqual(["lock.door", "light.a"]);
  });
  it("leaves out hidden, config and diagnostic entities unless asked", () => {
    expect(ids({ include: ALL })).not.toContain("sensor.diag");
    expect(ids({ include: ALL })).not.toContain("sensor.hidden");
    expect(ids({ include: ALL, show_categories: true })).toContain("sensor.diag");
    expect(ids({ include: ALL, show_hidden: true })).toContain("sensor.hidden");
    expect(ids({ include: [{ rules: [{ type: "entity_category", value: "diagnostic" }] }] })).toEqual(["sensor.diag"]);
    expect(ids({ entities: ["sensor.hidden"] })).toEqual(["sensor.hidden"]);
  });
  it("lets every kind of exclusion win, and says why", () => {
    const { items, excluded } = evaluate(
      hass,
      cfg({
        include: ALL,
        entities: ["light.c"],
        exclude: {
          entities: ["light.c"],
          devices: ["dev"],
          groups: [{ rules: [{ type: "domain", value: "lock" }] }],
        },
      })
    );
    expect(items).toEqual([]);
    expect(Object.fromEntries(excluded.map((x) => [x.info.id, x.reason]))).toEqual({
      "light.a": { kind: "device" },
      "light.b": { kind: "device" },
      "light.c": { kind: "entity" },
      "switch.d": { kind: "global" },
      "lock.door": { kind: "rule", index: 0 },
    });
  });
  it("excludes by attribute presence and by attribute value", () => {
    const by = (rule: any) => ids({ include: LIGHTS, exclude: { groups: [{ rules: [{ type: "attribute", ...rule }] }] } });
    expect(by({ name: "entity_id", op: "exists" })).toEqual(["light.c", "light.b"]);
    expect(by({ name: "power", op: "exists", negate: true })).toEqual(["light.c", "light.b"]);
    expect(by({ name: "power", op: "gt", value: 20 })).toEqual(["light.b", "light.a"]);
  });
  it("does not exclude anything with a rule that is still empty", () => {
    expect(ids({ include: LIGHTS, exclude: { groups: [{ rules: [{ type: "area" }] }] } })).toHaveLength(3);
  });
  it("can ignore the global label, which also works on the device", () => {
    expect(ids({ include: ALL, ignore_global_exclude: true })).toContain("switch.d");
    const h = { ...hass, devices: { dev: { ...hass.devices.dev, labels: ["easy_entities_hide"] } } };
    expect(ids({ include: LIGHTS }, h)).toEqual(["light.c"]);
  });
});

describe("sort", () => {
  it("sorts names naturally, using overridden names, with pinned first", () => {
    expect(ids({ include: LIGHTS })).toEqual(["light.c", "light.b", "light.a"]);
    expect(ids({ include: LIGHTS, overrides: { "light.a": { name: "Aaa" } } })[0]).toBe("light.a");
    expect(ids({ include: LIGHTS, sort: { reverse: true }, overrides: { "light.b": { pinned: true } } })).toEqual([
      "light.b",
      "light.a",
      "light.c",
    ]);
  });
  it("sorts attributes as numbers and keeps missing ones last both ways", () => {
    const sort = { by: "attribute" as const, attribute: "power" };
    expect(ids({ include: LIGHTS, sort })).toEqual(["light.b", "light.c", "light.a"]);
    expect(ids({ include: LIGHTS, sort: { ...sort, reverse: true } })).toEqual(["light.c", "light.b", "light.a"]);
  });
  it("applies the limit after sorting", () => {
    expect(ids({ include: LIGHTS, limit: 1 })).toEqual(["light.c"]);
  });
  it("keeps the written order of manual entities when sorting is off", () => {
    expect(ids({ entities: ["lock.door", "light.a"], sort: { by: "none" } })).toEqual(["lock.door", "light.a"]);
  });
});

describe("groups", () => {
  const groups = (group: EasyEntitiesConfig["group"]) =>
    evaluate(hass, cfg({ include: LIGHTS, group })).groups.map((g) => [g.key, g.hidden, g.items.map((e) => e.id)]);
  it("uses the entity's area before the device's, with the rest at the end", () => {
    expect(groups({ by: "area" })).toEqual([
      ["kitchen", false, ["light.a"]],
      ["living", false, ["light.b"]],
      ["", false, ["light.c"]],
    ]);
  });
  it("follows the chosen order and marks hidden groups", () => {
    expect(groups({ by: "area", order: ["living"], hidden: ["kitchen"], show_ungrouped: false })).toEqual([
      ["living", false, ["light.b"]],
      ["kitchen", true, ["light.a"]],
      ["", true, ["light.c"]],
    ]);
  });
  it("puts an entity in the group of each of its labels", () => {
    expect(groups({ by: "label" }).map((g) => g[0])).toEqual(["x", "y", ""]);
  });
});

describe("cards", () => {
  it("chooses the entity's card, then its type's, then the default", () => {
    const c = cfg({
      display: { card: { type: "button" }, by_domain: { light: { type: "light" } } },
      overrides: { "light.a": { card: { type: "gauge" }, name: "N", icon: "mdi:x" } },
    });
    expect(cardForEntity("light.a", c)).toEqual({ type: "gauge", entity: "light.a", name: "N", icon: "mdi:x" });
    expect(cardForEntity("light.b", c)).toEqual({ type: "light", entity: "light.b" });
    expect(cardForEntity("switch.d", c)).toEqual({ type: "button", entity: "switch.d" });
    expect(cardForEntity("switch.d", cfg({}))).toEqual({ type: "tile", entity: "switch.d" });
  });
  it("fills list cards, also through a custom parameter", () => {
    expect(cardForList(["light.a"], cfg({}))).toEqual({ type: "entities", entities: ["light.a"] });
    expect(
      cardForList(["light.a"], cfg({ display: { card: { type: "x", items: 1 }, card_param: "items" }, overrides: { "light.a": { name: "N" } } }))
    ).toEqual({ type: "x", items: [{ entity: "light.a", name: "N" }] });
    const row = { tap_action: { action: "toggle" } };
    expect(cardForList(["light.a"], cfg({ display: { row }, overrides: { "light.a": { name: "N" } } })).entities).toEqual([
      { ...row, entity: "light.a", name: "N" },
    ]);
    expect(cardForList(["light.a"], cfg({ display: { row, card: { type: "logbook" } } })).entities).toEqual(["light.a"]);
    expect(cardForEntity("light.a", cfg({ display: { card: { type: "glance" } } }))).toEqual({ type: "glance", entities: ["light.a"] });
  });
});

describe("card features", () => {
  const lamp = (modes?: string[], more = {}) =>
    entity("light.x", "on", { ...(modes && { supported_color_modes: modes }), ...more });
  const ok = (type: string, e = lamp()) => supportsFeature({ type }, e);
  it("follows what a light can do", () => {
    expect(ok("light-brightness", lamp(["onoff"]))).toBe(false);
    expect(ok("light-brightness")).toBe(false);
    for (const mode of ["brightness", "color_temp", "hs", "white"]) {
      expect(ok("light-brightness", lamp([mode]))).toBe(true);
    }
    expect(ok("light-color-temp", lamp(["hs"]))).toBe(false);
    expect(ok("light-color", lamp(["color_temp"]))).toBe(false);
    expect(ok("light-color-favorites", lamp(["color_temp"]))).toBe(true);
    expect(ok("light-effect", lamp(["hs"], { supported_features: 4 }))).toBe(false);
    expect(ok("light-effect", lamp(["hs"], { supported_features: 4, effect_list: ["a"] }))).toBe(true);
  });
  it("checks the entity type and its flags", () => {
    expect(ok("light-brightness", entity("switch.x", "on", { supported_color_modes: ["hs"] }))).toBe(false);
    expect(ok("toggle", entity("switch.x", "on"))).toBe(true);
    expect(ok("cover-position", entity("cover.x", "open", { supported_features: 3 }))).toBe(false);
    expect(ok("cover-position", entity("cover.x", "open", { supported_features: 7 }))).toBe(true);
  });
  it("keeps the features it does not know", () => {
    expect(ok("custom:thing")).toBe(true);
    expect(ok("constructor")).toBe(true);
    expect(supportsFeature("text", lamp())).toBe(true);
  });
  it("drops them from the card and leaves the configuration alone", () => {
    const c = cfg({ display: { card: { type: "tile", features: [{ type: "light-brightness" }, { type: "toggle" }] } } });
    const before = JSON.stringify(c);
    expect(cardForEntity("light.x", c, lamp(["onoff"])).features).toEqual([{ type: "toggle" }]);
    expect(cardForEntity("light.x", c, lamp(["hs"])).features).toHaveLength(2);
    expect(cardForEntity("lock.x", c, entity("lock.x", "locked"))).toEqual({ type: "tile", entity: "lock.x" });
    expect(JSON.stringify(c)).toBe(before);
  });
  it("picks the most capable entity as the example", () => {
    const h = makeHass([
      entity("light.a", "on", { supported_color_modes: ["onoff"] }),
      entity("light.b", "on", { supported_color_modes: ["brightness"] }),
      entity("light.c", "on", { supported_color_modes: ["brightness"] }),
    ]);
    expect(bestSample(["light.a", "light.b", "light.c"], h)).toBe("light.b");
    expect(bestSample(["light.a"], h)).toBe("light.a");
    expect(bestSample([], h)).toBeUndefined();
  });
});

describe("tracker", () => {
  const change = (id: string, patch: object) => ({
    ...hass,
    states: { ...hass.states, [id]: { ...hass.states[id], ...patch } },
  });
  it("ignores state changes the configuration does not look at", () => {
    const t = new Tracker();
    const c = cfg({ include: LIGHTS });
    const first = t.update(hass, c);
    expect(t.update(change("light.a", { state: "off" }), c)).toBe(first);
    expect(t.runs).toBe(1);
  });
  it("recomputes when a state or attribute in use changes", () => {
    const t = new Tracker();
    const c = cfg({ include: [{ rules: [{ type: "state", value: "on" }] }], exclude: { groups: [{ rules: [{ type: "attribute", name: "power", op: "gt", value: 1 }] }] } });
    t.update(hass, c);
    const on = change("light.b", { state: "on" });
    t.update(on, c);
    expect(t.runs).toBe(2);
    t.update({ ...on, states: { ...on.states, "light.b": { ...on.states["light.b"], attributes: { power: 0 } } } }, c);
    expect(t.runs).toBe(3);
  });
  it("recomputes when registries or the set of entities change", () => {
    const t = new Tracker();
    const c = cfg({ include: LIGHTS });
    t.update(hass, c);
    t.update({ ...hass, areas: { ...hass.areas } }, c);
    const { "light.a": _removed, ...rest } = hass.states;
    expect(t.update({ ...hass, states: rest }, c).items).toHaveLength(2);
    expect(t.runs).toBe(3);
  });
});

describe("validateConfig", () => {
  it.each([
    [{ include: {} }, "include"],
    [{ include: [{ rules: [{ type: "nope" }] }] }, "include[0].rules[0].type"],
    [{ exclude: { groups: [{ rules: [{ type: "attribute", op: "nope" }] }] } }, "exclude.groups[0].rules[0].op"],
    [{ exclude: { entities: "light.a" } }, "exclude.entities"],
    [{ group: { by: "room" } }, "group.by"],
    [{ display: { card: {} } }, "display.card"],
  ])("names the wrong field in %j", (config, path) => {
    expect(() => validateConfig(config)).toThrow(path);
  });
  it("accepts an empty configuration", () => {
    expect(() => validateConfig({ type: "custom:easy-entities-card" })).not.toThrow();
  });
});

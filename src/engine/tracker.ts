import type { EasyEntitiesConfig, RuleGroup } from "../config";
import type { Hass, HassEntity } from "../types";
import { evaluate, type Evaluation, type LabelNames } from "./evaluate";
import { readAttribute } from "./rules";

/** Shared, so that a missing argument is not mistaken for new labels. */
const NO_LABELS: LabelNames = {};

interface Dependencies {
  state: boolean;
  lastChanged: boolean;
  time: boolean;
  attributes: Set<string>;
}

/** What the result can depend on, besides the registries. */
export function dependencies(config: EasyEntitiesConfig): Dependencies {
  const deps: Dependencies = {
    state: config.sort?.by === "state",
    lastChanged: config.sort?.by === "last_changed",
    time: false,
    attributes: new Set(["friendly_name"]),
  };
  if (config.sort?.by === "attribute" && config.sort.attribute) deps.attributes.add(config.sort.attribute);
  const groups: RuleGroup[] = [...(config.include ?? []), ...(config.exclude?.groups ?? [])];
  for (const rule of groups.flatMap((g) => g.rules)) {
    if (rule.type === "state") deps.state = true;
    else if (rule.type === "last_changed") deps.lastChanged = deps.time = true;
    else if (rule.type === "device_class") deps.attributes.add("device_class");
    else if (rule.type === "attribute" && rule.name) deps.attributes.add(rule.name);
  }
  return deps;
}

function sameAttribute(a: HassEntity, b: HassEntity, name: string): boolean {
  const x = readAttribute(a.attributes, name);
  const y = readAttribute(b.attributes, name);
  if (x.exists !== y.exists) return false;
  if (x.value === y.value) return true;
  if (typeof x.value !== "object" || typeof y.value !== "object") return false;
  return JSON.stringify(x.value) === JSON.stringify(y.value);
}

/**
 * Home Assistant sends a new `hass` for every state change in the house. This keeps the last
 * result and computes a new one only when something the configuration looks at has changed.
 */
export class Tracker {
  public runs = 0;

  private _hass?: Hass;
  private _config?: EasyEntitiesConfig;
  private _labels?: LabelNames;
  private _deps!: Dependencies;
  private _result!: Evaluation;

  /** Drops the cached result, for rules that depend on the current time. */
  public invalidate(): void {
    this._hass = undefined;
  }

  public update(
    hass: Hass,
    config: EasyEntitiesConfig,
    labels: LabelNames = NO_LABELS
  ): Evaluation {
    if (config !== this._config) this._deps = dependencies(config);
    if (config !== this._config || labels !== this._labels || this._changed(hass)) {
      this._result = evaluate(hass, config, Date.now(), labels);
      this.runs++;
    }
    this._hass = hass;
    this._config = config;
    this._labels = labels;
    return this._result;
  }

  private _changed(hass: Hass): boolean {
    const old = this._hass;
    if (!old) return true;
    if (
      old.entities !== hass.entities ||
      old.devices !== hass.devices ||
      old.areas !== hass.areas ||
      old.floors !== hass.floors ||
      old.localize !== hass.localize
    ) {
      return true;
    }
    if (old.states === hass.states) return false;
    const ids = Object.keys(hass.states);
    if (ids.length !== Object.keys(old.states).length) return true;
    return ids.some((id) => {
      const a = old.states[id];
      const b = hass.states[id];
      if (a === b) return false;
      if (!a) return true;
      if (this._deps.state && a.state !== b.state) return true;
      if (this._deps.lastChanged && a.last_changed !== b.last_changed) return true;
      return [...this._deps.attributes].some((name) => !sameAttribute(a, b, name));
    });
  }
}

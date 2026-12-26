import { domainOf } from "../registry";
import type { CardConfig, HassEntity } from "../types";

/**
 * When an entity can use a card feature. Home Assistant hides the others but keeps their space,
 * and does not expose these conditions: they are copied from its `card-features` folder.
 */
type Check = (e: HassEntity, domain: string) => boolean;

const COLOR_MODES = ["hs", "xy", "rgb", "rgbw", "rgbww"];

const domains =
  (...allowed: string[]): Check =>
  (_, domain) =>
    allowed.includes(domain);

/** The entity type, with at least one of these bits in `supported_features`. */
const flags =
  (domain: string, ...bits: number[]): Check =>
  (e, d) =>
    d === domain && bits.some((bit) => (Number(e.attributes.supported_features ?? 0) & bit) !== 0);

const light =
  (...modes: string[]): Check =>
  (e, d) => {
    const supported = e.attributes.supported_color_modes;
    return d === "light" && Array.isArray(supported) && supported.some((mode) => modes.includes(mode));
  };

const all =
  (...checks: Check[]): Check =>
  (e, d) =>
    checks.every((check) => check(e, d));

const any =
  (...checks: Check[]): Check =>
  (e, d) =>
    checks.some((check) => check(e, d));

const hasItems =
  (attribute: string): Check =>
  (e) =>
    ((e.attributes[attribute] as unknown[] | undefined)?.length ?? 0) > 0;

const numericSensor: Check = (e, d) =>
  d === "sensor" && !!(e.attributes.unit_of_measurement || e.attributes.state_class);

const CHECKS: Record<string, Check> = {
  "alarm-modes": domains("alarm_control_panel"),
  "bar-gauge": numericSensor,
  button: domains("button", "input_button", "scene", "script"),
  "climate-fan-modes": flags("climate", 8),
  "climate-hvac-modes": domains("climate"),
  "climate-preset-modes": flags("climate", 16),
  "climate-swing-modes": flags("climate", 32),
  "climate-swing-horizontal-modes": flags("climate", 512),
  "counter-actions": domains("counter"),
  "cover-open-close": flags("cover", 1, 2),
  "cover-position": flags("cover", 4),
  "cover-position-favorite": flags("cover", 4),
  "cover-tilt": flags("cover", 16, 32),
  "cover-tilt-position": flags("cover", 128),
  "cover-tilt-favorite": flags("cover", 128),
  "date-set": (e, d) => d === "date" || d === "datetime" || (d === "input_datetime" && !!e.attributes.has_date),
  "fan-direction": flags("fan", 4),
  "fan-oscillate": flags("fan", 2),
  "fan-preset-modes": flags("fan", 8),
  "fan-speed": flags("fan", 1),
  "humidifier-modes": flags("humidifier", 1),
  "humidifier-toggle": domains("humidifier"),
  "lawn-mower-commands": flags("lawn_mower", 1, 2, 4, 8),
  "light-brightness": light(...COLOR_MODES, "color_temp", "brightness", "white"),
  "light-color": light(...COLOR_MODES),
  "light-color-favorites": light(...COLOR_MODES, "color_temp"),
  "light-color-temp": light("color_temp"),
  "light-effect": all(flags("light", 4), hasItems("effect_list")),
  "lock-commands": domains("lock"),
  "lock-open-door": flags("lock", 1),
  "media-player-playback": domains("media_player"),
  "media-player-sound-mode": all(flags("media_player", 65536), hasItems("sound_mode_list")),
  "media-player-source": flags("media_player", 2048),
  "media-player-volume-buttons": flags("media_player", 4),
  "media-player-volume-slider": flags("media_player", 4),
  "numeric-input": domains("number", "input_number"),
  "precipitation-forecast": domains("weather"),
  "select-options": domains("select", "input_select"),
  "target-humidity": any(domains("humidifier"), flags("climate", 4)),
  "target-temperature": any(flags("climate", 1, 2), flags("water_heater", 1)),
  "temperature-forecast": domains("weather"),
  "timer-actions": domains("timer"),
  "timer-presets": domains("timer"),
  toggle: domains("switch", "input_boolean", "light", "fan", "siren", "automation"),
  "trend-graph": numericSensor,
  "update-actions": flags("update", 1),
  "vacuum-commands": flags("vacuum", 4, 8, 16, 512, 1024, 8192),
  "vacuum-fan-speed": flags("vacuum", 32),
  "valve-open-close": flags("valve", 1, 2),
  "valve-position": flags("valve", 4),
  "valve-position-favorite": flags("valve", 4),
  "water-heater-operation-modes": domains("water_heater"),
};

/** Features this list does not know, such as custom ones, are always kept. */
export function supportsFeature(feature: unknown, entity: HassEntity): boolean {
  const type = (feature as { type?: unknown } | null)?.type;
  if (typeof type !== "string" || !Object.hasOwn(CHECKS, type)) return true;
  return CHECKS[type](entity, domainOf(entity.entity_id));
}

/** The same card without the features this entity cannot use. */
export function withoutUnsupported(card: CardConfig, entity: HassEntity): CardConfig {
  if (!Array.isArray(card.features)) return card;
  const features = card.features.filter((feature) => supportsFeature(feature, entity));
  if (features.length === card.features.length) return card;
  const { features: _all, ...rest } = card;
  return (features.length ? { ...rest, features } : rest) as CardConfig;
}

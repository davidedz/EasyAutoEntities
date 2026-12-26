import { TURN_OFF_ALLOWED, TURN_OFF_DEFAULT, type EasyEntitiesConfig } from "../config";
import { domainOf } from "../registry";
import type { HassEntity } from "../types";

/** Types that can be "on" in a way worth counting. A temperature sensor cannot. */
const COUNTABLE = new Set([
  ...TURN_OFF_ALLOWED,
  "binary_sensor",
  "cover",
  "valve",
  "lock",
  "vacuum",
  "lawn_mower",
  "remote",
]);
const INACTIVE = new Set([
  "off",
  "unavailable",
  "unknown",
  "closed",
  "locked",
  "idle",
  "standby",
  "docked",
]);

export const isCountable = (id: string): boolean => COUNTABLE.has(domainOf(id));

export const isActive = (entity: HassEntity | undefined): boolean =>
  entity !== undefined && isCountable(entity.entity_id) && !INACTIVE.has(entity.state);

export const isUnavailable = (entity: HassEntity | undefined): boolean =>
  entity === undefined || entity.state === "unavailable" || entity.state === "unknown";

/** Entities the group's button would switch off, out of the ones given. */
export function turnOffTargets(entities: (HassEntity | undefined)[], config: EasyEntitiesConfig): string[] {
  const wanted = config.group?.header?.turn_off_domains ?? TURN_OFF_DEFAULT;
  return entities
    .filter((e): e is HassEntity => isActive(e))
    .map((e) => e.entity_id)
    .filter((id) => wanted.includes(domainOf(id)) && TURN_OFF_ALLOWED.includes(domainOf(id)));
}

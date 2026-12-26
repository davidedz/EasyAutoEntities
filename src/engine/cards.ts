import { DEFAULT_CARD, type EasyEntitiesConfig } from "../config";
import { domainOf } from "../registry";
import type { CardConfig, HassEntity } from "../types";
import { withoutUnsupported } from "./features";

/** Built-in cards that take a list in `entities` instead of a single `entity`. */
const LIST_CARDS = new Set([
  "entities",
  "glance",
  "history-graph",
  "statistics-graph",
  "logbook",
  "map",
  "calendar",
]);

/** Cards whose list accepts options for each entity. */
export const acceptsRowOptions = (type: string): boolean =>
  type === "entities" || type === "glance" || type.startsWith("custom:");

/** Card used by an entity that has none of its own. */
export const cardForDomain = (domain: string, config: EasyEntitiesConfig): CardConfig =>
  config.display?.by_domain?.[domain] ?? config.display?.card ?? DEFAULT_CARD.each;

/** Card for one entity: its own card first, then the one for its type, then the default. */
export function cardForEntity(id: string, config: EasyEntitiesConfig, entity?: HassEntity): CardConfig {
  const override = config.overrides?.[id];
  const base = override?.card ?? cardForDomain(domainOf(id), config);
  const card: CardConfig = { ...(entity ? withoutUnsupported(base, entity) : base) };
  if (LIST_CARDS.has(card.type)) card.entities = [rowForEntity(id, config)];
  else {
    card.entity = id;
    if (override?.name) card.name = override.name;
    if (override?.icon) card.icon = override.icon;
  }
  return card;
}

function rowForEntity(
  id: string,
  config: EasyEntitiesConfig,
  options: Record<string, unknown> = {}
): string | Record<string, unknown> {
  const override = config.overrides?.[id];
  if (!override?.name && !override?.icon && !Object.keys(options).length) return id;
  return {
    ...options,
    entity: id,
    ...(override?.name && { name: override.name }),
    ...(override?.icon && { icon: override.icon }),
  };
}

/** One card that shows all the given entities. */
export function cardForList(ids: string[], config: EasyEntitiesConfig): CardConfig {
  const card = config.display?.card ?? DEFAULT_CARD.list;
  const options = acceptsRowOptions(card.type) ? (config.display?.row ?? undefined) : undefined;
  return {
    ...card,
    [config.display?.card_param || "entities"]: ids.map((id) => rowForEntity(id, config, options)),
  };
}

import { DEFAULT_CARD, type EasyEntitiesConfig } from "../config";
import { domainOf } from "../registry";
import type { CardConfig } from "../types";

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

/** Card for one entity: its own card first, then the one for its type, then the default. */
export function cardForEntity(id: string, config: EasyEntitiesConfig): CardConfig {
  const override = config.overrides?.[id];
  const base =
    override?.card ??
    config.display?.by_domain?.[domainOf(id)] ??
    config.display?.card ??
    DEFAULT_CARD.each;
  const card: CardConfig = { ...base };
  if (LIST_CARDS.has(card.type)) card.entities = [rowForEntity(id, config)];
  else {
    card.entity = id;
    if (override?.name) card.name = override.name;
    if (override?.icon) card.icon = override.icon;
  }
  return card;
}

function rowForEntity(id: string, config: EasyEntitiesConfig): string | Record<string, string> {
  const override = config.overrides?.[id];
  if (!override?.name && !override?.icon) return id;
  return {
    entity: id,
    ...(override.name && { name: override.name }),
    ...(override.icon && { icon: override.icon }),
  };
}

/** One card that shows all the given entities. */
export function cardForList(ids: string[], config: EasyEntitiesConfig): CardConfig {
  return {
    ...(config.display?.card ?? DEFAULT_CARD.list),
    [config.display?.card_param || "entities"]: ids.map((id) => rowForEntity(id, config)),
  };
}

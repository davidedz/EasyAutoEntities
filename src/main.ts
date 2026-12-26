import "./card/easy-entities-card";
import "./editor/easy-entities-card-editor";
import { CARD_TYPE } from "./config";
import { t } from "./localize";
import type { Hass } from "./types";

const hass = (document.querySelector("home-assistant") as { hass?: Hass } | null)?.hass;

window.customCards = window.customCards || [];
if (!window.customCards.some((card) => card.type === CARD_TYPE)) {
  window.customCards.push({
    type: CARD_TYPE,
    name: "Easy Entities Card",
    description: t(hass, "card.description"),
    preview: true,
    documentationURL: "https://github.com/davidedz/EasyAutoEntities",
  });
}

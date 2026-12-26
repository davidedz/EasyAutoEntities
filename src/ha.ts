/**
 * Everything taken from the Home Assistant frontend that is not a documented API lives here,
 * so that a breaking change upstream has one place to be fixed.
 */
import type { CardConfig, Hass, LovelaceCard } from "./types";

interface CardHelpers {
  createCardElement(config: CardConfig): LovelaceCard;
}

declare global {
  interface Window {
    loadCardHelpers?: () => Promise<CardHelpers>;
    customCards?: { type: string; name?: string; description?: string; preview?: boolean; documentationURL?: string }[];
  }
}

let helpers: Promise<CardHelpers> | undefined;

export function cardHelpers(): Promise<CardHelpers> {
  if (!helpers) {
    if (!window.loadCardHelpers) return Promise.reject(new Error("loadCardHelpers is not available"));
    helpers = window.loadCardHelpers();
  }
  return helpers;
}

/** `ha-form` is loaded by the frontend only when some built-in editor needs it. */
export async function loadHaForm(): Promise<boolean> {
  if (customElements.get("ha-form")) return true;
  try {
    const card = (await cardHelpers()).createCardElement({ type: "entities", entities: [] });
    await customElements.whenDefined(card.localName);
    await (card.constructor as any).getConfigElement?.();
    await Promise.race([
      customElements.whenDefined("ha-form"),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
  } catch (err) {
    console.warn("easy-entities-card: could not load ha-form", err);
  }
  return customElements.get("ha-form") !== undefined;
}

export const hasCardElementEditor = (): boolean =>
  customElements.get("hui-card-element-editor") !== undefined;

export const cardName = (hass: Hass, type: string): string =>
  hass.localize(`ui.panel.lovelace.editor.card.${type}.name`) || type;

/** Names of the entity types ("Light", "Switch") are translations loaded on demand. */
export function loadDomainNames(hass: Hass): void {
  void (hass as any).loadBackendTranslation?.("title");
}

export const domainName = (hass: Hass, domain: string): string =>
  hass.localize(`component.${domain}.title`) || domain;

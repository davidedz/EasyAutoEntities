import type { Hass } from "../types";
import en from "./en.json";
import it from "./it.json";

export type TextKey = keyof typeof en;

const languages: Record<string, Partial<Record<TextKey, string>>> = { en, it };

export function t(hass: Hass | undefined, key: TextKey, values: Record<string, string | number> = {}): string {
  const language = (hass?.locale?.language ?? hass?.language ?? "en").split("-")[0];
  const text = languages[language]?.[key] ?? en[key];
  return text.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ""));
}

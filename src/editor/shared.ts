import { LitElement, css, html, nothing, type TemplateResult } from "lit";
import { property } from "lit/decorators.js";
import type { EasyEntitiesConfig } from "../config";
import type { Evaluation } from "../engine/evaluate";
import { t, type TextKey } from "../localize";
import type { Hass } from "../types";

export interface FormField {
  name: string;
  selector: Record<string, unknown>;
}

/** Built-in form. Its events stop here: outside, Home Assistant would read them as ours. */
export function form(
  hass: Hass,
  fields: FormField[],
  data: Record<string, unknown>,
  labels: Record<string, string>,
  onChange: (data: Record<string, any>) => void
): TemplateResult {
  return html`<ha-form
    .hass=${hass}
    .schema=${fields}
    .data=${data}
    .computeLabel=${(field: FormField) => labels[field.name] ?? ""}
    @value-changed=${(ev: CustomEvent) => {
      ev.stopPropagation();
      onChange(ev.detail.value);
    }}
  ></ha-form>`;
}

export const field = (
  hass: Hass,
  selector: Record<string, unknown>,
  value: unknown,
  label: string,
  onChange: (value: any) => void
): TemplateResult =>
  form(hass, [{ name: "value", selector }], { value }, { value: label }, (data) => onChange(data.value));

export const select = (
  value: string,
  options: [value: string, label: string][],
  label: string,
  onChange: (value: string) => void
): TemplateResult => html`<select
  aria-label=${label}
  .value=${value}
  @change=${(ev: Event) => {
    ev.stopPropagation();
    onChange((ev.target as HTMLSelectElement).value);
  }}
>
  ${options.map(([v, text]) => html`<option value=${v} ?selected=${v === value}>${text}</option>`)}
</select>`;

export const iconButton = (
  icon: string,
  label: string,
  onClick: () => void,
  options: { pressed?: boolean; disabled?: boolean } = {}
): TemplateResult => html`<button
  class="icon"
  title=${label}
  aria-label=${label}
  aria-pressed=${options.pressed ?? nothing}
  ?disabled=${options.disabled}
  @click=${onClick}
>
  <ha-icon .icon=${icon}></ha-icon>
</button>`;

/** Base of the four tabs: they receive the configuration and hand back a new one. */
export class EditorTab extends LitElement {
  @property({ attribute: false }) public hass!: Hass;
  @property({ attribute: false }) public config!: EasyEntitiesConfig;
  @property({ attribute: false }) public result!: Evaluation;
  @property({ attribute: false }) public lovelace?: unknown;

  protected t(key: TextKey, values?: Record<string, string | number>): string {
    return t(this.hass, key, values);
  }

  protected change(patch: Partial<EasyEntitiesConfig>): void {
    this.dispatchEvent(new CustomEvent("eec-change", { detail: { ...this.config, ...patch } }));
  }
}

export const sharedStyles = css`
  :host {
    display: block;
    color: var(--primary-text-color);
  }
  h3 {
    margin: 24px 0 4px;
    font-size: 1rem;
    font-weight: 500;
  }
  h3:first-child {
    margin-top: 0;
  }
  p {
    margin: 0 0 12px;
    color: var(--secondary-text-color);
    font-size: 0.875rem;
    line-height: 1.4;
  }
  button {
    font: inherit;
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
  }
  button:focus-visible,
  select:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 1px;
  }
  button:disabled {
    opacity: 0.35;
    cursor: default;
  }
  button.icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    color: var(--secondary-text-color);
    --mdc-icon-size: 20px;
  }
  button.icon[aria-pressed="true"] {
    color: var(--primary-color);
  }
  button.text {
    min-height: 36px;
    padding: 4px 14px;
    border: 1px solid var(--divider-color);
    border-radius: 18px;
    color: var(--primary-color);
    font-size: 0.875rem;
    text-align: start;
  }
  button.text.danger {
    color: var(--error-color, #db4437);
  }
  select,
  input[type="search"] {
    min-height: 40px;
    box-sizing: border-box;
    padding: 0 10px;
    font: inherit;
    color: var(--primary-text-color);
    background: var(--card-background-color);
    border: 1px solid var(--divider-color);
    border-radius: 8px;
    min-width: 0;
  }
  .box {
    border: 1px solid var(--divider-color);
    border-radius: 12px;
    padding: 12px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .wrap {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .grow {
    flex: 1;
    min-width: 0;
  }
  .ellipsis {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .secondary {
    color: var(--secondary-text-color);
    font-size: 0.8125rem;
  }
`;

import { LitElement, css, html, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { CARD_TYPE } from "../config";
import { cardName, hasCardElementEditor } from "../ha";
import { t } from "../localize";
import type { CardConfig, Hass } from "../types";
import { field, select, sharedStyles } from "./shared";

const ENTITY_CARDS = ["tile", "button", "entity", "light", "thermostat", "humidifier", "gauge", "sensor", "media-control", "weather-forecast", "picture-entity", "alarm-panel", "history-graph"];
const LIST_CARDS = ["entities", "glance", "history-graph", "statistics-graph", "logbook", "map", "calendar"];
const FREE_CARDS = ["markdown", "button", "heading", "picture"];

/** Picks a card type and edits its options. Emits `eec-card` with the card, or undefined for none. */
@customElement("eec-card-chooser")
export class CardChooser extends LitElement {
  @property({ attribute: false }) public hass!: Hass;
  @property({ attribute: false }) public lovelace?: unknown;
  @property({ attribute: false }) public card?: CardConfig;
  /** Card in use when none is chosen here: its options can be edited too, which makes it a choice. */
  @property({ attribute: false }) public fallback?: CardConfig;
  @property() public kind: "entity" | "list" | "free" = "entity";
  /** Parameter filled by this card, hidden from the options being edited. */
  @property() public param = "entity";
  /** What to put in the parameter so that the options can be edited with a real example. */
  @property({ attribute: false }) public sample?: unknown;
  @property() public label = "";
  @property() public placeholder = "";
  /** The options are for this entity only, not an example of many. */
  @property({ type: Boolean }) public single = false;
  @property({ type: Boolean }) public open = false;

  /** Kept still while the options are open: a new example would restart the editor under the user. */
  @state() private _sample?: unknown;

  protected willUpdate(changed: PropertyValues): void {
    if (changed.get("kind") !== undefined) this.open = false;
    if (!this.open || changed.has("open") || this._sample === undefined) this._sample = this.sample;
  }

  private _emit(card?: CardConfig): void {
    this.dispatchEvent(new CustomEvent("eec-card", { detail: card }));
  }

  private _options(): [string, string][] {
    const builtIn = { entity: ENTITY_CARDS, list: LIST_CARDS, free: FREE_CARDS }[this.kind];
    const custom = (window.customCards ?? [])
      .filter((c) => c.type !== CARD_TYPE)
      .map((c): [string, string] => [`custom:${c.type}`, c.name || c.type]);
    const options: [string, string][] = [
      ["", this.placeholder],
      ...builtIn.map((type): [string, string] => [
        type,
        cardName(this.hass, type),
      ]),
      ...custom.sort((a, b) => a[1].localeCompare(b[1])),
    ];
    const current = this.card?.type;
    if (current && !options.some(([type]) => type === current)) options.push([current, current]);
    return options;
  }

  protected render() {
    const card = this.card ?? this.fallback;
    return html`
      <div class="row">
        <span class="grow">${this.label}</span>
        ${select(this.card?.type ?? "", this._options(), this.label, (type) =>
          this._emit(type ? { type } : undefined)
        )}
        ${card
          ? html`<button class="text" aria-expanded=${this.open} @click=${() => (this.open = !this.open)}>
              ${t(this.hass, this.open ? "card_chooser.close" : "card_chooser.options")}
            </button>`
          : nothing}
      </div>
      ${card && this.open ? html`<div class="box">${this._renderOptions(card)}</div>` : nothing}
    `;
  }

  /** Another entity picked in the editor becomes the example. It is never saved. */
  private _keepSample(next: CardConfig): void {
    const picked = next[this.param];
    if (this.kind !== "entity" || picked === this._sample) return;
    if (picked && !this.single) this._sample = picked;
    else this.requestUpdate();
  }

  private _strip(card: CardConfig): CardConfig {
    const { [this.param]: _filled, ...rest } = card;
    return rest as CardConfig;
  }

  private _renderOptions(card: CardConfig) {
    if (!hasCardElementEditor() || !this.lovelace) {
      return field(this.hass, { object: {} }, card, t(this.hass, "card_chooser.yaml"), (value) => {
        if (value?.type) this._emit(value);
      });
    }
    const value = this.kind === "free" ? card : { ...card, [this.param]: this._sample };
    return html`${this.kind === "free" || this.single ? nothing : html`<p>${t(this.hass, "card_chooser.sample")}</p>`}
    <hui-card-element-editor
      .hass=${this.hass}
      .lovelace=${this.lovelace}
      .value=${value}
      @config-changed=${(ev: CustomEvent) => {
        ev.stopPropagation();
        const next = ev.detail.config as CardConfig | undefined;
        if (!next?.type || ev.detail.error) return;
        this._keepSample(next);
        const result = this.kind === "free" ? next : this._strip(next);
        if (JSON.stringify(result) !== JSON.stringify(card)) this._emit(result);
      }}
      @GUImode-changed=${(ev: Event) => ev.stopPropagation()}
    ></hui-card-element-editor>`;
  }

  static styles = [
    sharedStyles,
    css`
      .row {
        flex-wrap: wrap;
      }
      select {
        max-width: 220px;
      }
      .box {
        margin-top: 8px;
      }
    `,
  ];
}

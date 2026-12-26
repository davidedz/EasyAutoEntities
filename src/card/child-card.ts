import { LitElement, css, html, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { cardHelpers } from "../ha";
import type { CardConfig, Hass, LovelaceCard } from "../types";

/** Hosts one card and keeps its element alive for as long as its type stays the same. */
@customElement("eec-child-card")
export class ChildCard extends LitElement {
  @property({ attribute: false }) public hass?: Hass;
  @property({ attribute: false }) public config?: CardConfig;
  @property({ type: Boolean }) public preview = false;

  @state() private _card?: LovelaceCard;
  @state() private _error?: string;

  private _applied?: string;
  private _type?: string;

  constructor() {
    super();
    // Sent by cards whose element was not loaded yet when they were created.
    this.addEventListener("ll-rebuild", (ev) => {
      ev.stopPropagation();
      this._card = undefined;
      this._applied = undefined;
      void this._build();
    });
  }

  static styles = css`
    :host {
      display: block;
      min-width: 0;
    }
    .error {
      padding: 8px 12px;
      border-radius: 8px;
      color: var(--error-color, #db4437);
      border: 1px solid currentColor;
      overflow-wrap: anywhere;
    }
  `;

  protected willUpdate(changed: PropertyValues): void {
    if (changed.has("config")) void this._build();
    if (this._card) {
      if (this.hass) this._card.hass = this.hass;
      this._card.preview = this.preview;
    }
  }

  private async _build(): Promise<void> {
    const config = this.config;
    if (!config) return;
    const json = JSON.stringify(config);
    if (json === this._applied) return;
    this._applied = json;
    try {
      if (this._card && this._type === config.type) {
        this._card.setConfig(config);
        this._error = undefined;
        return;
      }
      const { createCardElement } = await cardHelpers();
      if (this._applied !== json) return;
      const card = createCardElement(config);
      if (this.hass) card.hass = this.hass;
      card.preview = this.preview;
      this._type = config.type;
      this._error = undefined;
      this._card = card;
    } catch (err) {
      this._card = undefined;
      this._error = err instanceof Error ? err.message : String(err);
    }
  }

  protected render() {
    if (this._error) return html`<div class="error">${this.config?.type}: ${this._error}</div>`;
    return html`${this._card}`;
  }
}

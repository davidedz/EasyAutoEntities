import { LitElement, css, html, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { validateConfig, type EasyEntitiesConfig } from "../config";
import type { LabelNames } from "../engine/evaluate";
import { prune } from "../engine/suggest";
import { Tracker } from "../engine/tracker";
import { loadDomainNames, loadHaForm } from "../ha";
import { t } from "../localize";
import { fetchLabels } from "../registry";
import type { CardConfig, Hass } from "../types";
import "./entities-tab";
import "./filters-tab";
import "./groups-tab";
import "./look-tab";

const TABS = ["filters", "entities", "look", "groups"] as const;
type Tab = (typeof TABS)[number];
/** State changes are frequent: redrawing the forms for each one would make typing slow. */
const REFRESH_MS = 1000;

@customElement("easy-entities-card-editor")
export class EasyEntitiesCardEditor extends LitElement {
  @property({ attribute: false }) public lovelace?: unknown;

  @state() private _hass?: Hass;
  @state() private _config?: EasyEntitiesConfig;
  @state() private _tab: Tab = "filters";
  @state() private _form?: boolean;
  @state() private _labels?: LabelNames;

  private _latest?: Hass;
  private _refresh?: number;
  private _tracker = new Tracker();

  public set hass(hass: Hass) {
    this._latest = hass;
    const old = this._hass;
    if (!old || old.entities !== hass.entities || old.localize !== hass.localize) {
      this._hass = hass;
    } else if (!this._refresh) {
      this._refresh = window.setTimeout(() => {
        this._refresh = undefined;
        this._hass = this._latest;
      }, REFRESH_MS);
    }
  }

  public setConfig(config: CardConfig): void {
    validateConfig(config);
    this._config = config;
  }

  connectedCallback(): void {
    super.connectedCallback();
    void loadHaForm().then((ok) => (this._form = ok));
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this._refresh);
    this._refresh = undefined;
  }

  protected willUpdate(changed: PropertyValues): void {
    if (this._hass && changed.has("_hass") && !changed.get("_hass")) {
      loadDomainNames(this._hass);
      void fetchLabels(this._hass).then((labels) => {
        this._labels = Object.fromEntries(labels.map((l) => [l.label_id, l]));
      });
    }
  }

  private _change(ev: CustomEvent<EasyEntitiesConfig>): void {
    ev.stopPropagation();
    this._config = prune(ev.detail);
    this.dispatchEvent(
      new CustomEvent("config-changed", { bubbles: true, composed: true, detail: { config: this._config } })
    );
  }

  protected render() {
    const hass = this._hass;
    if (!hass || !this._config || this._form === undefined) return nothing;
    if (!this._form) return html`<p>${t(hass, "editor.no_form")}</p>`;
    const result = this._tracker.update(hass, this._config, this._labels);
    return html`
      <div class="tabs" role="tablist">
        ${TABS.map(
          (tab) => html`<button
            role="tab"
            aria-selected=${tab === this._tab}
            @click=${() => (this._tab = tab)}
          >
            ${t(hass, `tab.${tab}`)}${tab === "entities" ? html` <span>${result.items.length}</span>` : nothing}
          </button>`
        )}
      </div>
      <div role="tabpanel">${this._renderTab(hass, this._config, result)}</div>
    `;
  }

  private _renderTab(hass: Hass, config: EasyEntitiesConfig, result: ReturnType<Tracker["update"]>) {
    switch (this._tab) {
      case "filters":
        return html`<eec-filters-tab
          .hass=${hass} .config=${config} .result=${result} .lovelace=${this.lovelace}
          @eec-change=${this._change}
        ></eec-filters-tab>`;
      case "entities":
        return html`<eec-entities-tab
          .hass=${hass} .config=${config} .result=${result} .lovelace=${this.lovelace}
          @eec-change=${this._change}
          @eec-tab=${(ev: CustomEvent<Tab>) => (this._tab = ev.detail)}
        ></eec-entities-tab>`;
      case "look":
        return html`<eec-look-tab
          .hass=${hass} .config=${config} .result=${result} .lovelace=${this.lovelace}
          @eec-change=${this._change}
        ></eec-look-tab>`;
      case "groups":
        return html`<eec-groups-tab
          .hass=${hass} .config=${config} .result=${result} .lovelace=${this.lovelace}
          @eec-change=${this._change}
        ></eec-groups-tab>`;
    }
  }

  static styles = css`
    :host {
      display: block;
    }
    .tabs {
      display: flex;
      overflow-x: auto;
      margin-bottom: 16px;
      border-bottom: 1px solid var(--divider-color);
    }
    button {
      flex: 1 0 auto;
      min-height: 44px;
      padding: 0 12px;
      font: inherit;
      color: var(--secondary-text-color);
      background: none;
      border: 0;
      border-bottom: 2px solid transparent;
      cursor: pointer;
    }
    button[aria-selected="true"] {
      color: var(--primary-color);
      border-bottom-color: var(--primary-color);
    }
    button:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: -2px;
    }
    button span {
      padding: 1px 7px;
      border-radius: 10px;
      font-size: 0.75rem;
      color: var(--primary-text-color);
      background: var(--divider-color);
    }
  `;
}

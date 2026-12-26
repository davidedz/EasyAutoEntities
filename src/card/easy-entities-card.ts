import { LitElement, css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
import { validateConfig, type EasyEntitiesConfig } from "../config";
import { isActive, isCountable, isUnavailable, turnOffTargets } from "../engine/activity";
import { cardForEntity, cardForList } from "../engine/cards";
import type { EntityGroup, Evaluation, LabelNames } from "../engine/evaluate";
import { dependencies, Tracker } from "../engine/tracker";
import { loadDomainNames } from "../ha";
import { t } from "../localize";
import { fetchLabels } from "../registry";
import type { CardConfig, Hass } from "../types";
import "./child-card";

const QUICK_FILTERS = ["all", "on", "unavailable"] as const;
type QuickFilter = (typeof QUICK_FILTERS)[number];

const GROUP_ICONS: Record<string, string> = {
  area: "mdi:texture-box",
  floor: "mdi:floor-plan",
  label: "mdi:label-outline",
  device: "mdi:devices",
  domain: "mdi:shape-outline",
};
const CONFIRM_MS = 4000;

@customElement("easy-entities-card")
export class EasyEntitiesCard extends LitElement {
  @property({ attribute: false }) public hass?: Hass;
  @property({ type: Boolean }) public preview = false;

  @state() private _config?: EasyEntitiesConfig;
  @state() private _labels?: LabelNames;
  @state() private _query = "";
  @state() private _quick: QuickFilter = "all";
  @state() private _toggled: Record<string, boolean> = {};
  @state() private _confirming?: string;

  private _tracker = new Tracker();
  private _result?: Evaluation;
  private _timer?: number;
  private _confirmTimer?: number;

  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement("easy-entities-card-editor");
  }

  static getStubConfig(): Partial<EasyEntitiesConfig> {
    return {
      include: [{ rules: [{ type: "domain", value: ["light"] }] }],
      group: { by: "area", header: { count: true, turn_off: true } },
    };
  }

  public setConfig(config: CardConfig): void {
    validateConfig(config);
    this._config = config;
    this._toggled = this._loadToggled();
    this._startTimer();
  }

  public getCardSize(): number {
    return Math.max(1, (this._result?.items.length ?? 3) + (this._result?.groups.length ?? 0));
  }

  public getGridOptions() {
    return { columns: 12, min_columns: 3, rows: "auto" };
  }

  connectedCallback(): void {
    super.connectedCallback();
    this._startTimer();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this._timer);
    clearTimeout(this._confirmTimer);
    this._timer = undefined;
  }

  /** "Changed in the last 10 minutes" stops being true without any state change. */
  private _startTimer(): void {
    clearInterval(this._timer);
    this._timer = undefined;
    if (!this.isConnected || !this._config || !dependencies(this._config).time) return;
    this._timer = window.setInterval(() => {
      this._tracker.invalidate();
      this.requestUpdate();
    }, 30_000);
  }

  protected willUpdate(changed: PropertyValues): void {
    if (!this.hass || !this._config) return;
    if (changed.has("_config")) {
      if (this._config.group?.by === "domain") loadDomainNames(this.hass);
      if (this._config.group?.by === "label") {
        void fetchLabels(this.hass).then((labels) => {
          this._labels = Object.fromEntries(labels.map((l) => [l.label_id, l]));
        });
      }
    }
    this._result = this._tracker.update(this.hass, this._config, this._labels);
  }

  protected updated(): void {
    const hide =
      !this.preview && this._config?.empty?.mode === "hide" && this._result?.items.length === 0;
    if (this.hidden !== hide) {
      this.hidden = hide;
      this.style.display = hide ? "none" : "";
      this.dispatchEvent(new CustomEvent("card-visibility-changed", { bubbles: true, composed: true, detail: { value: !hide } }));
    }
  }

  private get _storageKey(): string {
    const c = this._config;
    return `easy-entities-card:${location.pathname}:${c?.title ?? ""}:${c?.group?.by ?? ""}`;
  }

  private _loadToggled(): Record<string, boolean> {
    try {
      return JSON.parse(localStorage.getItem(this._storageKey) ?? "{}");
    } catch {
      return {};
    }
  }

  private _isOpen(group: EntityGroup): boolean {
    const header = this._config!.group?.header;
    if (!this._hasHeaders || header?.collapsible === false || this._query) return true;
    return this._toggled[group.key] ?? !header?.collapsed;
  }

  private _toggle(group: EntityGroup): void {
    this._toggled = { ...this._toggled, [group.key]: !this._isOpen(group) };
    try {
      localStorage.setItem(this._storageKey, JSON.stringify(this._toggled));
    } catch {
      // Private browsing: the choice lasts until the page is closed.
    }
  }

  private get _hasHeaders(): boolean {
    const group = this._config!.group;
    return (group?.by ?? "none") !== "none" && group?.header?.show !== false;
  }

  private _visibleIds(group: EntityGroup): string[] {
    const query = this._query.trim().toLowerCase();
    return group.items
      .filter((e) => {
        const live = this.hass!.states[e.id];
        if (this._quick === "on" && !isActive(live)) return false;
        if (this._quick === "unavailable" && !isUnavailable(live)) return false;
        if (!query) return true;
        const name = this._config!.overrides?.[e.id]?.name ?? "";
        return `${name} ${e.name} ${e.id} ${e.area?.name ?? ""}`.toLowerCase().includes(query);
      })
      .map((e) => e.id);
  }

  private _turnOff(group: EntityGroup, targets: string[]): void {
    clearTimeout(this._confirmTimer);
    if (this._config!.group?.header?.confirm && this._confirming !== group.key) {
      this._confirming = group.key;
      this._confirmTimer = window.setTimeout(() => (this._confirming = undefined), CONFIRM_MS);
      return;
    }
    this._confirming = undefined;
    void this.hass!.callService("homeassistant", "turn_off", {}, { entity_id: targets });
  }

  protected render() {
    if (!this.hass || !this._config || !this._result) return nothing;
    const config = this._config;
    if (this._result.items.length === 0) return this._renderEmpty();

    const groups = this._result.groups
      .filter((group) => !group.hidden)
      .map((group) => ({ group, ids: this._visibleIds(group) }))
      .filter(({ ids }) => ids.length > 0);

    return html`
      ${config.title ? html`<h2>${config.title}</h2>` : nothing} ${this._renderToolbar()}
      ${groups.length === 0
        ? html`<p class="message">${t(this.hass, "card.no_results")}</p>`
        : repeat(
            groups,
            ({ group }) => group.key,
            ({ group, ids }) => this._renderGroup(group, ids)
          )}
    `;
  }

  private _renderEmpty(): TemplateResult | typeof nothing {
    const empty = this._config!.empty;
    if (empty?.mode === "hide" && !this.preview) return nothing;
    if (empty?.mode === "card" && empty.card) {
      return html`<eec-child-card .hass=${this.hass} .config=${empty.card} .preview=${this.preview}></eec-child-card>`;
    }
    return html`
      ${this._config!.title ? html`<h2>${this._config!.title}</h2>` : nothing}
      <p class="message">${empty?.text || t(this.hass, "card.empty")}</p>
    `;
  }

  private _renderToolbar(): TemplateResult | typeof nothing {
    const toolbar = this._config!.toolbar;
    if (!toolbar?.search && !toolbar?.quick_filters) return nothing;
    return html`
      <div class="toolbar">
        ${toolbar.search
          ? html`<input
              type="search"
              .value=${this._query}
              placeholder=${t(this.hass, "card.search")}
              aria-label=${t(this.hass, "card.search")}
              @input=${(ev: InputEvent) => (this._query = (ev.target as HTMLInputElement).value)}
            />`
          : nothing}
        ${toolbar.quick_filters
          ? html`<div class="chips">
              ${QUICK_FILTERS.map(
                (filter) => html`<button
                  class="chip"
                  aria-pressed=${this._quick === filter}
                  @click=${() => (this._quick = filter)}
                >
                  ${t(this.hass, `card.quick_${filter}`)}
                </button>`
              )}
            </div>`
          : nothing}
      </div>
    `;
  }

  private _renderGroup(group: EntityGroup, ids: string[]): TemplateResult {
    const open = this._isOpen(group);
    return html`
      <section>
        ${this._hasHeaders ? this._renderHeader(group, ids, open) : nothing}
        ${open ? this._renderCards(ids) : nothing}
      </section>
    `;
  }

  private _renderHeader(group: EntityGroup, ids: string[], open: boolean): TemplateResult {
    const config = this._config!;
    const header = config.group?.header;
    const by = config.group!.by!;
    const name = group.name || t(this.hass, `card.ungrouped_${by}` as never);
    const states = ids.map((id) => this.hass!.states[id]);
    const targets = header?.turn_off ? turnOffTargets(states, config) : [];
    const collapsible = header?.collapsible !== false;
    const content = html`
      <ha-icon .icon=${group.icon || GROUP_ICONS[by]}></ha-icon>
      <span class="name">${name}</span>
      ${header?.count !== false ? html`<span class="count">${this._countText(ids)}</span>` : nothing}
      ${collapsible
        ? html`<ha-icon class="chevron" .icon=${open ? "mdi:chevron-up" : "mdi:chevron-down"}></ha-icon>`
        : nothing}
    `;
    return html`
      <div class="header">
        ${collapsible
          ? html`<button class="heading" aria-expanded=${open} @click=${() => this._toggle(group)}>${content}</button>`
          : html`<div class="heading">${content}</div>`}
        ${targets.length
          ? html`<button
              class="off ${this._confirming === group.key ? "confirm" : ""}"
              title=${t(this.hass, "card.turn_off", { count: targets.length })}
              aria-label=${`${name}: ${t(this.hass, "card.turn_off", { count: targets.length })}`}
              @click=${() => this._turnOff(group, targets)}
            >
              <ha-icon icon="mdi:power"></ha-icon>
              ${this._confirming === group.key
                ? t(this.hass, "card.turn_off_confirm", { count: targets.length })
                : nothing}
            </button>`
          : nothing}
      </div>
    `;
  }

  private _countText(ids: string[]): string {
    if (!ids.some(isCountable)) {
      return t(this.hass, ids.length === 1 ? "card.count_one" : "card.count", { total: ids.length });
    }
    const on = ids.filter((id) => isActive(this.hass!.states[id])).length;
    return t(this.hass, on === 1 ? "card.count_on_one" : "card.count_on", { on, total: ids.length });
  }

  private _renderCards(ids: string[]): TemplateResult {
    const config = this._config!;
    if (config.display?.mode === "list") {
      return html`<eec-child-card
        .hass=${this.hass}
        .config=${cardForList(ids, config)}
        .preview=${this.preview}
      ></eec-child-card>`;
    }
    const columns = config.display?.columns;
    const template = columns ? `repeat(${columns}, minmax(0, 1fr))` : "repeat(auto-fill, minmax(min(100%, 170px), 1fr))";
    return html`<div class="grid" style=${styleMap({ gridTemplateColumns: template })}>
      ${repeat(
        ids,
        (id) => id,
        (id) => html`<eec-child-card
          .hass=${this.hass}
          .config=${cardForEntity(id, config, this.hass!.states[id])}
          .preview=${this.preview}
        ></eec-child-card>`
      )}
    </div>`;
  }

  static styles = css`
    :host {
      display: block;
      color: var(--primary-text-color);
    }
    h2 {
      margin: 0 4px 8px;
      font-size: 1.25rem;
      font-weight: 500;
    }
    .grid {
      display: grid;
      gap: var(--ha-section-grid-row-gap, 8px);
    }
    section + section {
      margin-top: 16px;
    }
    button {
      font: inherit;
      color: inherit;
      background: none;
      border: 0;
      cursor: pointer;
    }
    button:focus-visible,
    input:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: 1px;
    }
    .header {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-bottom: 4px;
    }
    .heading {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 40px;
      padding: 0 4px;
      border-radius: 8px;
      text-align: start;
      --mdc-icon-size: 20px;
    }
    .heading > ha-icon {
      flex: none;
      color: var(--secondary-text-color);
    }
    .name {
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .count {
      flex: 1;
      color: var(--secondary-text-color);
      font-size: 0.875rem;
      white-space: nowrap;
    }
    .off {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-width: 40px;
      min-height: 40px;
      border-radius: 20px;
      color: var(--secondary-text-color);
      --mdc-icon-size: 20px;
    }
    .off.confirm {
      padding: 0 14px;
      color: var(--error-color, #db4437);
      border: 1px solid currentColor;
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 12px;
    }
    input {
      flex: 1 1 160px;
      min-width: 0;
      min-height: 40px;
      box-sizing: border-box;
      padding: 0 14px;
      font: inherit;
      color: inherit;
      background: var(--ha-card-background, var(--card-background-color));
      border: 1px solid var(--divider-color);
      border-radius: 20px;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .chip {
      min-height: 40px;
      padding: 0 14px;
      border: 1px solid var(--divider-color);
      border-radius: 20px;
    }
    .chip[aria-pressed="true"] {
      background: var(--primary-color);
      border-color: var(--primary-color);
      color: var(--text-primary-color, #fff);
    }
    .message {
      margin: 0;
      padding: 16px;
      text-align: center;
      color: var(--secondary-text-color);
    }
  `;
}

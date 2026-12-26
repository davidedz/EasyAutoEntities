import { css, html, nothing, type TemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import { GLOBAL_HIDE_LABEL, type Override, type Rule } from "../config";
import { cardForDomain } from "../engine/cards";
import type { ExcludeReason } from "../engine/evaluate";
import { domainName } from "../ha";
import { deviceName, fetchLabels, type EntityInfo } from "../registry";
import type { CardConfig } from "../types";
import "./card-chooser";
import { EditorTab, form, iconButton, sharedStyles } from "./shared";

const PAGE = 100;

@customElement("eec-entities-tab")
export class EntitiesTab extends EditorTab {
  @state() private _query = "";
  @state() private _open?: string;
  @state() private _limit = PAGE;
  @state() private _confirm?: string;
  @state() private _error?: string;

  protected render() {
    const query = this._query.trim().toLowerCase();
    const matches = (e: EntityInfo): boolean =>
      `${this.config.overrides?.[e.id]?.name ?? ""} ${e.name} ${e.id} ${e.area?.name ?? ""}`
        .toLowerCase()
        .includes(query);
    const items = this.result.items.filter(matches);
    const excluded = this.result.excluded.filter((x) => matches(x.info));
    const known = new Set(this.result.excluded.map((x) => x.info.id));
    const stale = (this.config.exclude?.entities ?? []).filter(
      (id) => !known.has(id) && id.toLowerCase().includes(query)
    );

    return html`
      <input
        type="search"
        placeholder=${this.t("card.search")}
        aria-label=${this.t("card.search")}
        .value=${this._query}
        @input=${(ev: InputEvent) => {
          this._query = (ev.target as HTMLInputElement).value;
          this._limit = PAGE;
        }}
      />
      ${this._error ? html`<p class="error" role="alert">${this._error}</p>` : nothing}
      <h3>${this.t("entities.shown", { count: items.length })}</h3>
      ${items.length ? nothing : html`<p>${this.t("entities.none")}</p>`}
      <ul>
        ${repeat(
          items.slice(0, this._limit),
          (e) => e.id,
          (e) => this._renderItem(e)
        )}
      </ul>
      ${items.length > this._limit
        ? html`<button class="text" @click=${() => (this._limit += PAGE)}>${this.t("entities.more")}</button>`
        : nothing}
      ${excluded.length || stale.length
        ? html`<h3>${this.t("entities.excluded", { count: excluded.length + stale.length })}</h3>
            <ul>
              ${excluded.slice(0, this._limit).map(({ info, reason }) => this._renderExcluded(info, reason))}
              ${stale.map(
                (id) => html`<li>
                  <div class="row">
                    <div class="grow">
                      <div class="ellipsis">${id}</div>
                      <div class="secondary">${this.t("entities.reason_stale")}</div>
                    </div>
                    ${this._restoreButton(() => this._restoreEntity(id))}
                  </div>
                </li>`
              )}
            </ul>`
        : nothing}
    `;
  }

  private _summary(e: EntityInfo): TemplateResult {
    const state = this.hass.states[e.id];
    const override = this.config.overrides?.[e.id];
    const where = [e.area?.name, state && (this.hass.formatEntityState?.(state) ?? state.state)];
    return html`
      ${override?.icon
        ? html`<ha-icon .icon=${override.icon}></ha-icon>`
        : html`<ha-state-icon .hass=${this.hass} .stateObj=${state}></ha-state-icon>`}
      <div class="grow">
        <div class="ellipsis">${override?.name || e.name}</div>
        <div class="secondary ellipsis">${[...where, e.id].filter(Boolean).join(" · ")}</div>
      </div>
    `;
  }

  private _renderItem(e: EntityInfo): TemplateResult {
    const open = this._open === e.id;
    const pinned = this.config.overrides?.[e.id]?.pinned ?? false;
    return html`<li>
      <div class="row">
        ${this._summary(e)}
        ${iconButton(
          pinned ? "mdi:pin" : "mdi:pin-outline",
          this.t(pinned ? "entities.unpin" : "entities.pin"),
          () => this._override(e.id, { pinned: pinned ? undefined : true }),
          { pressed: pinned }
        )}
        ${iconButton("mdi:pencil-outline", this.t("entities.edit"), () => {
          this._open = open ? undefined : e.id;
          this._confirm = undefined;
        }, { pressed: open })}
        ${iconButton("mdi:eye-off-outline", this.t("entities.exclude"), () => this._excludeEntity(e.id))}
      </div>
      ${open ? this._renderDetails(e) : nothing}
    </li>`;
  }

  private _renderDetails(e: EntityInfo): TemplateResult {
    const override = this.config.overrides?.[e.id] ?? {};
    const attributes = Object.entries(this.hass.states[e.id]?.attributes ?? {});
    return html`<div class="details">
      ${form(
        this.hass,
        [
          { name: "name", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } },
        ],
        { name: override.name ?? "", icon: override.icon ?? "" },
        { name: this.t("entities.name"), icon: this.t("entities.icon") },
        ({ name, icon }) => this._override(e.id, { name, icon })
      )}
      ${this.config.display?.mode === "list"
        ? nothing
        : html`<eec-card-chooser
            .hass=${this.hass}
            .lovelace=${this.lovelace}
            .card=${override.card}
            .fallback=${cardForDomain(e.domain, this.config)}
            .sample=${e.id}
            single
            .label=${this.t("entities.own_card")}
            .placeholder=${this.t("look.same_as_others")}
            @eec-card=${(ev: CustomEvent<CardConfig | undefined>) => this._override(e.id, { card: ev.detail })}
          ></eec-card-chooser>`}

      <h4>${this.t("entities.exclude_all")}</h4>
      <div class="wrap">
        ${e.device
          ? html`<button class="text" @click=${() => this._excludeDevice(e.device!.id)}>
              ${this.t("entities.exclude_device", { name: deviceName(e.device) })}
            </button>`
          : nothing}
        ${e.area
          ? html`<button
              class="text"
              @click=${() => this._addGroup("exclude", { type: "area", value: [e.area!.area_id] })}
            >
              ${this.t("entities.exclude_area", { name: e.area.name })}
            </button>`
          : nothing}
        <button class="text" @click=${() => this._addGroup("exclude", { type: "domain", value: [e.domain] })}>
          ${this.t("entities.exclude_domain", { name: domainName(this.hass, e.domain) })}
        </button>
        ${this._renderGlobalHide(e)}
      </div>

      <h4>${this.t("entities.attributes")}</h4>
      <p>${this.t("entities.attributes_help")}</p>
      <div class="attributes">
        ${attributes.map(([name, value]) => this._renderAttribute(name, value))}
      </div>
    </div>`;
  }

  private _renderGlobalHide(e: EntityInfo): TemplateResult | typeof nothing {
    if (!this.hass.user?.is_admin) return nothing;
    if (!e.registered) return html`<p>${this.t("entities.no_registry")}</p>`;
    const confirming = this._confirm === e.id;
    return html`<button
      class="text danger"
      @click=${() => {
        if (confirming) void this._setGlobalHide(e.id, true);
        else this._confirm = e.id;
      }}
    >
      ${this.t(confirming ? "entities.hide_everywhere_confirm" : "entities.hide_everywhere")}
    </button>`;
  }

  private _renderAttribute(name: string, value: unknown): TemplateResult {
    const simple = value !== null && typeof value !== "object" && value !== "";
    const text = typeof value === "object" ? JSON.stringify(value) : String(value);
    const exists: Rule = { type: "attribute", name, op: "exists" };
    const equals: Rule = { type: "attribute", name, op: "eq", value };
    return html`<div class="attribute">
      <div class="grow">
        <div class="ellipsis">${name}</div>
        <div class="secondary ellipsis" title=${text}>${text}</div>
      </div>
      <select
        aria-label=${this.t("entities.attribute_action", { name })}
        @change=${(ev: Event) => {
          const target = ev.target as HTMLSelectElement;
          const [where, what] = target.value.split(":") as ["include" | "exclude", string];
          target.value = "";
          this._addGroup(where, what === "exists" ? exists : equals);
        }}
      >
        <option value="" selected>${this.t("entities.make_rule")}</option>
        <option value="exclude:exists">${this.t("entities.exclude_has")}</option>
        ${simple ? html`<option value="exclude:equals">${this.t("entities.exclude_equals")}</option>` : nothing}
        <option value="include:exists">${this.t("entities.include_has")}</option>
        ${simple ? html`<option value="include:equals">${this.t("entities.include_equals")}</option>` : nothing}
      </select>
    </div>`;
  }

  private _renderExcluded(e: EntityInfo, reason: ExcludeReason): TemplateResult {
    return html`<li class="excluded">
      <div class="row">
        ${this._summary(e)} ${this._renderRestore(e, reason)}
      </div>
      <div class="secondary reason">
        ${this.t(`entities.reason_${reason.kind}`, {
          index: reason.kind === "rule" ? reason.index + 1 : "",
          name: e.device ? deviceName(e.device) : "",
        })}
      </div>
    </li>`;
  }

  private _renderRestore(e: EntityInfo, reason: ExcludeReason): TemplateResult | typeof nothing {
    switch (reason.kind) {
      case "entity":
        return this._restoreButton(() => this._restoreEntity(e.id));
      case "device":
        return this._restoreButton(() => {
          const { exclude } = this.config;
          this.change({
            exclude: { ...exclude, devices: exclude?.devices?.filter((id) => id !== e.device?.id) },
          });
        });
      case "rule":
        return html`<button
          class="text"
          @click=${() => this.dispatchEvent(new CustomEvent("eec-tab", { detail: "filters" }))}
        >
          ${this.t("entities.go_to_rule")}
        </button>`;
      case "global": {
        const own = this.hass.entities[e.id]?.labels?.includes(GLOBAL_HIDE_LABEL);
        if (!own || !this.hass.user?.is_admin) return nothing;
        return this._restoreButton(() => void this._setGlobalHide(e.id, false));
      }
    }
  }

  private _restoreButton(onClick: () => void): TemplateResult {
    return html`<button class="text" @click=${onClick}>${this.t("entities.restore")}</button>`;
  }

  private _override(id: string, patch: Partial<Override>): void {
    const { overrides } = this.config;
    this.change({ overrides: { ...overrides, [id]: { ...overrides?.[id], ...patch } } });
  }

  private _excludeEntity(id: string): void {
    const { exclude } = this.config;
    this.change({ exclude: { ...exclude, entities: [...(exclude?.entities ?? []), id] } });
  }

  private _restoreEntity(id: string): void {
    const { exclude } = this.config;
    this.change({ exclude: { ...exclude, entities: exclude?.entities?.filter((x) => x !== id) } });
  }

  private _excludeDevice(id: string): void {
    const { exclude } = this.config;
    this.change({ exclude: { ...exclude, devices: [...(exclude?.devices ?? []), id] } });
  }

  private _addGroup(where: "include" | "exclude", rule: Rule): void {
    const group = { rules: [rule] };
    const { include, exclude } = this.config;
    if (where === "include") this.change({ include: [...(include ?? []), group] });
    else this.change({ exclude: { ...exclude, groups: [...(exclude?.groups ?? []), group] } });
  }

  /** Changes the entity in Home Assistant itself, not in this card. */
  private async _setGlobalHide(entityId: string, hide: boolean): Promise<void> {
    this._confirm = undefined;
    this._error = undefined;
    try {
      const labels = await fetchLabels(this.hass, true);
      if (hide && !labels.some((l) => l.label_id === GLOBAL_HIDE_LABEL)) {
        // Home Assistant derives the id from the name: "Easy entities hide" -> easy_entities_hide.
        const created = await this.hass.callWS<{ label_id: string }>({
          type: "config/label_registry/create",
          name: "Easy entities hide",
          icon: "mdi:eye-off",
        });
        if (created.label_id !== GLOBAL_HIDE_LABEL) throw new Error(`label id: ${created.label_id}`);
        void fetchLabels(this.hass, true);
      }
      const entry = await this.hass.callWS<{ labels: string[] }>({
        type: "config/entity_registry/get",
        entity_id: entityId,
      });
      const others = entry.labels.filter((l) => l !== GLOBAL_HIDE_LABEL);
      await this.hass.callWS({
        type: "config/entity_registry/update",
        entity_id: entityId,
        labels: hide ? [...others, GLOBAL_HIDE_LABEL] : others,
      });
    } catch (err) {
      this._error = this.t("entities.global_error", { error: (err as Error)?.message ?? String(err) });
    }
  }

  static styles = [
    sharedStyles,
    css`
      input {
        width: 100%;
        margin-bottom: 16px;
      }
      ul {
        list-style: none;
        margin: 0;
        padding: 0;
      }
      li {
        padding: 6px 0;
        border-bottom: 1px solid var(--divider-color);
      }
      li .row {
        gap: 4px;
      }
      li .row > .grow {
        margin-inline-start: 8px;
      }
      ha-icon,
      ha-state-icon {
        flex: none;
        color: var(--secondary-text-color);
      }
      .excluded .row > .grow,
      .excluded ha-state-icon {
        opacity: 0.6;
      }
      .reason {
        margin-inline-start: 36px;
      }
      .details {
        display: grid;
        gap: 12px;
        padding: 12px 0;
      }
      h4 {
        margin: 8px 0 0;
        font-size: 0.875rem;
        font-weight: 500;
      }
      .details p {
        margin: 0;
      }
      .attribute {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 4px 0;
      }
      .attribute select {
        max-width: 45%;
      }
      .error {
        color: var(--error-color, #db4437);
      }
    `,
  ];
}

import { css, html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { keyed } from "lit/directives/keyed.js";
import { repeat } from "lit/directives/repeat.js";
import { DEFAULT_CARD, SORT_BY, type EasyEntitiesConfig } from "../config";
import { acceptsRowOptions } from "../engine/cards";
import { attributeNames, bestSample } from "../engine/suggest";
import { cardName, domainName } from "../ha";
import { domainOf } from "../registry";
import type { CardConfig } from "../types";
import "./card-chooser";
import { EditorTab, field, form, iconButton, select, sharedStyles, type FormField } from "./shared";

const ofDomain = (ids: string[], domain: string): string[] => ids.filter((id) => domainOf(id) === domain);

const SECONDARY_INFO = [
  "entity-id",
  "last-changed",
  "last-updated",
  "last-triggered",
  "position",
  "tilt-position",
  "brightness",
] as const;

@customElement("eec-look-tab")
export class LookTab extends EditorTab {
  /** Type just added: its options start open. */
  @state() private _added?: string;

  private _display(patch: NonNullable<EasyEntitiesConfig["display"]>): void {
    this.change({ display: { ...this.config.display, ...patch } });
  }

  protected render() {
    const { config, hass } = this;
    const mode = config.display?.mode ?? "each";
    const list = mode === "list";
    const sortBy = config.sort?.by ?? "name";
    const emptyMode = config.empty?.mode ?? "message";
    const ids = this.result.items.map((e) => e.id);

    return html`
      ${field(hass, { text: {} }, config.title ?? "", this.t("look.title"), (title) => this.change({ title }))}

      <h3>${this.t("look.card")}</h3>
      <div class="modes" role="group" aria-label=${this.t("look.card")}>
        ${(["each", "list"] as const).map(
          (m) => html`<button
            aria-pressed=${m === mode}
            @click=${() =>
              // A card made for one entity does not work for a list, and the other way round.
              m !== mode && this._display({ mode: m === "each" ? undefined : m, card: undefined })}
          >
            <strong>${this.t(`look.mode_${m}`)}</strong>
            <span class="secondary">${this.t(`look.mode_${m}_help`)}</span>
          </button>`
        )}
      </div>
      <eec-card-chooser
        .hass=${hass}
        .lovelace=${this.lovelace}
        .kind=${list ? "list" : "entity"}
        .param=${list ? config.display?.card_param || "entities" : "entity"}
        .sample=${list ? ids.slice(0, 3) : bestSample(ids, hass)}
        .card=${config.display?.card}
        .fallback=${DEFAULT_CARD[mode]}
        .label=${this.t("look.default_card")}
        .placeholder=${this.t("look.default", { name: cardName(hass, DEFAULT_CARD[mode].type) })}
        @eec-card=${(ev: CustomEvent<CardConfig | undefined>) => this._display({ card: ev.detail })}
      ></eec-card-chooser>
      ${list
        ? html`${this._renderRow(config.display?.card?.type ?? DEFAULT_CARD.list.type)}
          ${field(hass, { text: {} }, config.display?.card_param ?? "", this.t("look.card_param"), (card_param) =>
            this._display({ card_param })
          )}`
        : html`${this._renderByDomain(ids)}
          ${field(
            hass,
            { number: { min: 0, max: 12, mode: "box" } },
            config.display?.columns ?? 0,
            this.t("look.columns"),
            (columns) => this._display({ columns: columns || undefined })
          )}`}

      <h3>${this.t("look.sort")}</h3>
      <div class="row">
        <span class="grow">${this.t("look.sort_by")}</span>
        ${select(
          sortBy,
          SORT_BY.map((by) => [by, this.t(`sort.${by}`)]),
          this.t("look.sort_by"),
          (by) =>
            this.change({
              sort: { ...config.sort, by: by === "name" ? undefined : (by as typeof sortBy), attribute: undefined },
            })
        )}
      </div>
      ${sortBy === "attribute"
        ? field(
            hass,
            { select: { options: attributeNames(this.result.items), custom_value: true, mode: "dropdown" } },
            config.sort?.attribute ?? "",
            this.t("filters.attribute_name"),
            (attribute) => this.change({ sort: { ...config.sort, attribute } })
          )
        : nothing}
      ${this._form(
        [
          { name: "reverse", selector: { boolean: {} } },
          { name: "limit", selector: { number: { min: 0, mode: "box" } } },
        ],
        { reverse: config.sort?.reverse ?? false, limit: config.limit ?? 0 },
        { reverse: this.t("look.reverse"), limit: this.t("look.limit") },
        ({ reverse, limit }) =>
          this.change({
            sort: { ...config.sort, reverse: reverse || undefined },
            limit: limit || undefined,
          })
      )}

      <h3>${this.t("look.toolbar")}</h3>
      ${this._form(
        [
          { name: "search", selector: { boolean: {} } },
          { name: "quick_filters", selector: { boolean: {} } },
        ],
        {
          search: config.toolbar?.search ?? false,
          quick_filters: config.toolbar?.quick_filters ?? false,
        },
        { search: this.t("look.search"), quick_filters: this.t("look.quick_filters") },
        ({ search, quick_filters }) =>
          this.change({
            toolbar: { search: search || undefined, quick_filters: quick_filters || undefined },
          })
      )}

      <h3>${this.t("look.empty")}</h3>
      <div class="row">
        <span class="grow">${this.t("look.empty_when")}</span>
        ${select(
          emptyMode,
          (["message", "hide", "card"] as const).map((m) => [m, this.t(`look.empty_${m}`)]),
          this.t("look.empty_when"),
          (m) => this.change({ empty: { ...config.empty, mode: m as typeof emptyMode } })
        )}
      </div>
      ${emptyMode === "message"
        ? field(hass, { text: {} }, config.empty?.text ?? "", this.t("look.empty_text"), (text) =>
            this.change({ empty: { ...config.empty, text } })
          )
        : nothing}
      ${emptyMode === "card"
        ? html`<eec-card-chooser
            .hass=${hass}
            .lovelace=${this.lovelace}
            .kind=${"free"}
            .card=${config.empty?.card}
            .label=${this.t("look.empty_card")}
            .placeholder=${this.t("look.choose")}
            @eec-card=${(ev: CustomEvent<CardConfig | undefined>) =>
              this.change({ empty: { ...config.empty, card: ev.detail } })}
          ></eec-card-chooser>`
        : nothing}
    `;
  }

  private _form(
    fields: FormField[],
    data: Record<string, unknown>,
    labels: Record<string, string>,
    onChange: (data: Record<string, any>) => void
  ) {
    return form(this.hass, fields, data, labels, onChange);
  }

  /** What each entity of the list shows and does. Home Assistant's card editor sets it one entity at a time. */
  private _renderRow(type: string) {
    if (!acceptsRowOptions(type)) return nothing;
    const row = this.config.display?.row ?? {};
    const actions = ["tap_action", "hold_action", "double_tap_action"] as const;
    const fields: FormField[] = actions.map((name) => ({ name, selector: { ui_action: {} } }));
    const labels: Record<string, string> = Object.fromEntries(actions.map((a) => [a, this.t(`look.${a}`)]));
    if (type === "entities") {
      const options = SECONDARY_INFO.map((value) => ({ value, label: this.t(`secondary.${value}`) }));
      fields.unshift({ name: "secondary_info", selector: { select: { mode: "dropdown", options } } });
      labels.secondary_info = this.t("look.secondary_info");
    }
    return html`<div class="box">
      <p>${this.t("look.row")}</p>
      ${this._form(fields, row, labels, (data) => {
        const next = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined && v !== ""));
        this._display({ row: next });
      })}
    </div>`;
  }

  private _renderByDomain(ids: string[]) {
    const cards = this.config.display?.by_domain ?? {};
    const save = (domain: string, card?: CardConfig): void => {
      const { [domain]: _old, ...rest } = cards;
      this._display({ by_domain: card ? { ...cards, [domain]: card } : rest });
    };
    const free = [...new Set(ids.map(domainOf))].filter((d) => !(d in cards)).sort();
    return html`
      ${repeat(
        Object.entries(cards),
        ([domain]) => domain,
        ([domain, card]) => html`<div class="row type">
          <eec-card-chooser
            class="grow"
            .hass=${this.hass}
            .lovelace=${this.lovelace}
            .card=${card}
            .sample=${bestSample(ofDomain(ids, domain), this.hass) ??
            bestSample(ofDomain(Object.keys(this.hass.states), domain), this.hass)}
            .open=${this._added === domain}
            .label=${domainName(this.hass, domain)}
            .placeholder=${this.t("look.same_as_others")}
            @eec-card=${(ev: CustomEvent<CardConfig | undefined>) => save(domain, ev.detail)}
          ></eec-card-chooser>
          ${iconButton("mdi:delete-outline", this.t("look.remove_type"), () => save(domain))}
        </div>`
      )}
      ${free.length
        ? html`<div class="row">
            <span class="grow">${this.t("look.by_type")}</span>
            ${keyed(free.join(), select(
              "",
              [["", this.t("look.add_type")], ...free.map((d): [string, string] => [d, domainName(this.hass, d)])],
              this.t("look.by_type"),
              (domain) => {
                if (!domain) return;
                this._added = domain;
                save(domain, { ...(this.config.display?.card ?? DEFAULT_CARD.each) });
              }
            ))}
          </div>`
        : nothing}
    `;
  }

  static styles = [
    sharedStyles,
    css`
      :host {
        display: grid;
        gap: 12px;
      }
      h3 {
        margin: 12px 0 0;
      }
      .type {
        align-items: start;
      }
      .modes {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
        gap: 8px;
      }
      .modes button {
        display: grid;
        gap: 4px;
        align-content: start;
        padding: 12px;
        text-align: start;
        border: 1px solid var(--divider-color);
        border-radius: 12px;
      }
      .modes button[aria-pressed="true"] {
        border-color: var(--primary-color);
        box-shadow: inset 0 0 0 1px var(--primary-color);
      }
      .modes strong {
        font-weight: 500;
      }
    `,
  ];
}

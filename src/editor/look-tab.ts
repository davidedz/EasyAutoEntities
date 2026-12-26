import { css, html, nothing } from "lit";
import { customElement } from "lit/decorators.js";
import { SORT_BY, type EasyEntitiesConfig } from "../config";
import { attributeNames } from "../engine/suggest";
import { domainName } from "../ha";
import { domainOf } from "../registry";
import type { CardConfig } from "../types";
import "./card-chooser";
import { EditorTab, field, form, iconButton, select, sharedStyles, type FormField } from "./shared";

@customElement("eec-look-tab")
export class LookTab extends EditorTab {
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
        .sample=${list ? ids.slice(0, 3) : ids[0]}
        .card=${config.display?.card}
        .label=${this.t("look.default_card")}
        .placeholder=${this.t(list ? "look.default_entities" : "look.default_tile")}
        @eec-card=${(ev: CustomEvent<CardConfig | undefined>) => this._display({ card: ev.detail })}
      ></eec-card-chooser>
      ${list
        ? field(hass, { text: {} }, config.display?.card_param ?? "", this.t("look.card_param"), (card_param) =>
            this._display({ card_param })
          )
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

  private _renderByDomain(ids: string[]) {
    const cards = this.config.display?.by_domain ?? {};
    const save = (domain: string, card?: CardConfig): void => {
      const { [domain]: _old, ...rest } = cards;
      this._display({ by_domain: card ? { ...cards, [domain]: card } : rest });
    };
    const free = [...new Set(ids.map(domainOf))].filter((d) => !(d in cards)).sort();
    return html`
      ${Object.entries(cards).map(
        ([domain, card]) => html`<div class="row">
          <eec-card-chooser
            class="grow"
            .hass=${this.hass}
            .lovelace=${this.lovelace}
            .card=${card}
            .sample=${ids.find((id) => domainOf(id) === domain) ??
            Object.keys(this.hass.states).find((id) => domainOf(id) === domain)}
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
            ${select(
              "",
              [["", this.t("look.add_type")], ...free.map((d): [string, string] => [d, domainName(this.hass, d)])],
              this.t("look.by_type"),
              (domain) => domain && save(domain, { type: "tile" })
            )}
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

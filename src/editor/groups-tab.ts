import { css, html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import { GROUP_BY, TURN_OFF_ALLOWED, TURN_OFF_DEFAULT, type EasyEntitiesConfig, type GroupBy } from "../config";
import type { EntityGroup } from "../engine/evaluate";
import { domainName } from "../ha";
import { EditorTab, form, iconButton, select, sharedStyles } from "./shared";

@customElement("eec-groups-tab")
export class GroupsTab extends EditorTab {
  @state() private _dragged?: string;

  private _group(patch: NonNullable<EasyEntitiesConfig["group"]>): void {
    this.change({ group: { ...this.config.group, ...patch } });
  }

  protected render() {
    const by = this.config.group?.by ?? "none";
    return html`
      <div class="row">
        <span class="grow">${this.t("groups.by")}</span>
        ${select(
          by,
          GROUP_BY.map((value) => [value, this.t(`groups.by_${value}`)]),
          this.t("groups.by"),
          (value) => this._group({ by: value as GroupBy, order: undefined, hidden: undefined })
        )}
      </div>
      ${by === "none" ? html`<p>${this.t("groups.none_help")}</p>` : this._renderOptions(by)}
    `;
  }

  private _renderOptions(by: GroupBy) {
    const header = this.config.group?.header ?? {};
    const shown = header.show !== false;
    const fields = [
      { name: "show", selector: { boolean: {} } },
      ...(shown
        ? [
            { name: "count", selector: { boolean: {} } },
            { name: "collapsible", selector: { boolean: {} } },
            ...(header.collapsible !== false ? [{ name: "collapsed", selector: { boolean: {} } }] : []),
            { name: "turn_off", selector: { boolean: {} } },
            ...(header.turn_off
              ? [
                  { name: "confirm", selector: { boolean: {} } },
                  {
                    name: "turn_off_domains",
                    selector: {
                      select: {
                        multiple: true,
                        mode: "dropdown",
                        options: TURN_OFF_ALLOWED.map((d) => ({ value: d, label: domainName(this.hass, d) })),
                      },
                    },
                  },
                ]
              : []),
          ]
        : []),
    ];
    const defaults = {
      show: true,
      count: true,
      collapsible: true,
      collapsed: false,
      turn_off: false,
      confirm: false,
    };
    return html`
      <h3>${this.t("groups.order")}</h3>
      <p>${this.t("groups.order_help")}</p>
      ${this._renderList(by)}
      <h3>${this.t("groups.header")}</h3>
      ${form(
        this.hass,
        fields,
        { ...defaults, turn_off_domains: TURN_OFF_DEFAULT, ...header },
        Object.fromEntries(fields.map((f) => [f.name, this.t(`groups.${f.name}` as never)])),
        (data) => {
          const next: Record<string, unknown> = {};
          for (const [key, value] of Object.entries(data)) {
            if (key in defaults && value === defaults[key as keyof typeof defaults]) continue;
            if (key === "turn_off_domains" && String(value) === String(TURN_OFF_DEFAULT)) continue;
            next[key] = value;
          }
          this._group({ header: next });
        }
      )}
    `;
  }

  private _renderList(by: GroupBy) {
    const groups = this.result.groups;
    const named = groups.filter((g) => g.key);
    const rest = groups.find((g) => !g.key);
    if (!groups.length) return html`<p>${this.t("entities.none")}</p>`;
    return html`<ul>
      ${repeat(
        named,
        (g) => g.key,
        (g, i) => html`<li
          draggable="true"
          class=${this._dragged === g.key ? "dragged" : ""}
          @dragstart=${(ev: DragEvent) => {
            this._dragged = g.key;
            ev.dataTransfer!.effectAllowed = "move";
            ev.dataTransfer!.setData("text/plain", g.key);
          }}
          @dragend=${() => (this._dragged = undefined)}
          @dragover=${(ev: DragEvent) => this._dragged && ev.preventDefault()}
          @drop=${(ev: DragEvent) => {
            ev.preventDefault();
            ev.stopPropagation();
            const from = named.findIndex((x) => x.key === this._dragged);
            this._dragged = undefined;
            if (from >= 0) this._move(named, from, i);
          }}
        >
          <ha-icon class="handle" icon="mdi:drag"></ha-icon>
          ${this._renderName(g, g.name)}
          ${iconButton("mdi:arrow-up", this.t("groups.up", { name: g.name }), () => this._move(named, i, i - 1), { disabled: i === 0 })}
          ${iconButton("mdi:arrow-down", this.t("groups.down", { name: g.name }), () => this._move(named, i, i + 1), { disabled: i === named.length - 1 })}
          ${iconButton(
            g.hidden ? "mdi:eye-off-outline" : "mdi:eye-outline",
            this.t(g.hidden ? "groups.show_group" : "groups.hide_group", { name: g.name }),
            () => {
              const hidden = this.config.group?.hidden ?? [];
              this._group({ hidden: g.hidden ? hidden.filter((k) => k !== g.key) : [...hidden, g.key] });
            }
          )}
        </li>`
      )}
      ${rest
        ? html`<li>
            <span class="handle"></span>
            ${this._renderName(rest, this.t(`card.ungrouped_${by}` as never))}
            ${iconButton(
              rest.hidden ? "mdi:eye-off-outline" : "mdi:eye-outline",
              this.t(rest.hidden ? "groups.show_group" : "groups.hide_group", {
                name: this.t(`card.ungrouped_${by}` as never),
              }),
              () => this._group({ show_ungrouped: rest.hidden ? undefined : false })
            )}
          </li>`
        : nothing}
    </ul>`;
  }

  private _renderName(group: EntityGroup, name: string) {
    return html`<div class="grow ${group.hidden ? "off" : ""}">
      <div class="ellipsis">${name}</div>
      <div class="secondary">
        ${this.t(group.items.length === 1 ? "card.count_one" : "card.count", { total: group.items.length })}
      </div>
    </div>`;
  }

  private _move(groups: EntityGroup[], from: number, to: number): void {
    const keys = groups.map((g) => g.key);
    keys.splice(to, 0, ...keys.splice(from, 1));
    // Groups with no entity right now keep the place they had after the visible ones.
    const absent = (this.config.group?.order ?? []).filter((key) => !keys.includes(key));
    this._group({ order: [...keys, ...absent] });
  }

  static styles = [
    sharedStyles,
    css`
      ul {
        list-style: none;
        margin: 0;
        padding: 0;
      }
      li {
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 4px 0;
        border-bottom: 1px solid var(--divider-color);
      }
      .handle {
        width: 24px;
        flex: none;
        cursor: grab;
        color: var(--secondary-text-color);
      }
      .dragged,
      .off {
        opacity: 0.5;
      }
    `,
  ];
}

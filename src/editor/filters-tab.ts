import { css, html, nothing, type TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";
import {
  ATTRIBUTE_OPS,
  RULE_TYPES,
  VALUE_OPS,
  type AttributeRule,
  type Rule,
  type RuleGroup,
  type RuleType,
  type StateRule,
} from "../config";
import {
  allEntities,
  attributeNames,
  attributeValues,
  candidates,
  listValues,
} from "../engine/suggest";
import { isEmptyValue } from "../engine/rules";
import { domainName } from "../ha";
import type { EntityInfo } from "../registry";
import { EditorTab, field, form, iconButton, select, sharedStyles } from "./shared";

const REGISTRY_SELECTORS: Partial<Record<RuleType, Record<string, unknown>>> = {
  area: { area: { multiple: true } },
  floor: { floor: { multiple: true } },
  label: { label: { multiple: true } },
  device: { device: { multiple: true } },
};

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : isEmptyValue(v) ? [] : [v]);

@customElement("eec-filters-tab")
export class FiltersTab extends EditorTab {
  private _all: EntityInfo[] = [];

  protected render() {
    this._all = allEntities(this.hass);
    const { config } = this;
    return html`
      <h3>${this.t("filters.include")}</h3>
      <p>${this.t("filters.include_help")}</p>
      ${this._groups(config.include ?? [], (include) => this.change({ include }))}
      ${field(
        this.hass,
        { entity: { multiple: true } },
        config.entities ?? [],
        this.t("filters.manual"),
        (entities) => this.change({ entities })
      )}
      <h3>${this.t("filters.exclude")}</h3>
      <p>${this.t("filters.exclude_help")}</p>
      ${this._groups(config.exclude?.groups ?? [], (groups) =>
        this.change({ exclude: { ...config.exclude, groups } })
      )}
      <h3>${this.t("filters.more")}</h3>
      ${form(
        this.hass,
        ["show_categories", "show_hidden", "ignore_global_exclude"].map((name) => ({
          name,
          selector: { boolean: {} },
        })),
        {
          show_categories: config.show_categories ?? false,
          show_hidden: config.show_hidden ?? false,
          ignore_global_exclude: config.ignore_global_exclude ?? false,
        },
        {
          show_categories: this.t("filters.show_categories"),
          show_hidden: this.t("filters.show_hidden"),
          ignore_global_exclude: this.t("filters.ignore_global"),
        },
        (data) =>
          this.change({
            show_categories: data.show_categories || undefined,
            show_hidden: data.show_hidden || undefined,
            ignore_global_exclude: data.ignore_global_exclude || undefined,
          })
      )}
    `;
  }

  private _groups(groups: RuleGroup[], save: (groups: RuleGroup[]) => void): TemplateResult {
    const replace = (index: number, group?: RuleGroup): void =>
      save(groups.flatMap((g, i) => (i === index ? (group ? [group] : []) : [g])));
    return html`
      ${groups.map(
        (group, i) => html`
          ${i > 0 ? html`<div class="or">${this.t("filters.or")}</div>` : nothing}
          <div class="box">
            ${group.rules.map((rule, j) => {
              const setRule = (next?: Rule): void => {
                const rules = group.rules.flatMap((r, k) => (k === j ? (next ? [next] : []) : [r]));
                replace(i, rules.length ? { ...group, rules } : undefined);
              };
              return this._rule(rule, candidates(this._all, group, j), setRule);
            })}
            <button
              class="text"
              @click=${() => replace(i, { ...group, rules: [...group.rules, { type: "area" }] })}
            >
              ${this.t("filters.add_rule")}
            </button>
          </div>
        `
      )}
      <button class="text add" @click=${() => save([...groups, { rules: [{ type: "domain" }] }])}>
        ${this.t(groups.length ? "filters.add_group" : "filters.add_first")}
      </button>
    `;
  }

  private _rule(rule: Rule, scope: EntityInfo[], save: (rule?: Rule) => void): TemplateResult {
    // "Attribute is exists" does not read well: rules with their own comparison use "when".
    const compares = rule.type === "attribute" || rule.type === "state" || rule.type === "last_changed";
    return html`
      <div class="rule">
        <div class="row">
          ${select(
            rule.type,
            RULE_TYPES.map((type) => [type, this.t(`rule.${type}`)]),
            this.t("filters.rule_type"),
            (type) => save({ type, ...(rule.negate && { negate: true }) } as Rule)
          )}
          ${select(
            rule.negate ? "not" : "is",
            [
              ["is", this.t(compares ? "filters.when" : "filters.is")],
              ["not", this.t(compares ? "filters.when_not" : "filters.is_not")],
            ],
            this.t("filters.negate"),
            (value) => save({ ...rule, negate: value === "not" || undefined } as Rule)
          )}
          <span class="grow"></span>
          ${iconButton("mdi:delete-outline", this.t("filters.delete_rule"), () => save())}
        </div>
        ${this._value(rule, scope, save)}
      </div>
    `;
  }

  private _value(rule: Rule, scope: EntityInfo[], save: (rule: Rule) => void): TemplateResult {
    if (rule.type === "attribute") return this._attribute(rule, scope, save);
    if (rule.type === "state") {
      const op = rule.op ?? "in";
      return html`${this._operator(rule, VALUE_OPS, op, save)}
      ${this._operand(op, rule.value, listValues(scope, "state"), (value) => save({ ...rule, value }))}`;
    }
    if (rule.type === "last_changed") {
      return field(
        this.hass,
        { number: { min: 1, mode: "box", unit_of_measurement: "min" } },
        rule.minutes,
        this.t("filters.minutes"),
        (minutes) => save({ ...rule, minutes })
      );
    }
    const setValue = (value: string[]): void => save({ ...rule, value });
    const value = asArray(rule.value);
    const registry = REGISTRY_SELECTORS[rule.type];
    if (registry) return field(this.hass, registry, value, this.t(`rule.${rule.type}`), setValue);
    const isPattern = rule.type === "entity_id" || rule.type === "name";
    const options =
      rule.type === "entity_category"
        ? ["config", "diagnostic"].map((v) => ({ value: v, label: this.t(`category.${v}` as never) }))
        : listValues(scope, rule.type).map((v) => ({
            value: v,
            label: rule.type === "domain" ? domainName(this.hass, v) : v,
          }));
    return this._multi(
      value,
      options,
      this.t(isPattern ? "filters.pattern" : `rule.${rule.type}`),
      setValue
    );
  }

  private _attribute(
    rule: AttributeRule,
    scope: EntityInfo[],
    save: (rule: Rule) => void
  ): TemplateResult {
    const op = rule.op ?? "exists";
    return html`
      ${field(
        this.hass,
        { select: { options: attributeNames(scope), custom_value: true, mode: "dropdown" } },
        rule.name ?? "",
        this.t("filters.attribute_name"),
        (name) => save({ ...rule, name })
      )}
      ${this._operator(rule, ATTRIBUTE_OPS, op, save)}
      ${op === "exists" || op === "has_value"
        ? nothing
        : this._operand(op, rule.value, rule.name ? attributeValues(scope, rule.name) : [], (value) =>
            save({ ...rule, value })
          )}
    `;
  }

  private _operator(
    rule: AttributeRule | StateRule,
    ops: readonly string[],
    op: string,
    save: (rule: Rule) => void
  ): TemplateResult {
    return html`<div class="operator">
      ${select(
        op,
        ops.map((o) => [o, this.t(`op.${o}` as never)]),
        this.t("filters.operator"),
        (next) => {
          const { value, ...rest } = rule;
          const list = asArray(value);
          const converted =
            next === "exists" || next === "has_value" ? undefined : next === "in" ? list : list[0];
          save({
            ...rest,
            op: next,
            ...(!isEmptyValue(converted) && { value: converted }),
          } as Rule);
        }
      )}
    </div>`;
  }

  private _operand(
    op: string,
    value: unknown,
    suggestions: string[],
    onChange: (value: unknown) => void
  ): TemplateResult {
    const label = this.t("filters.value");
    if (op === "in") {
      return this._multi(asArray(value), suggestions.map((v) => ({ value: v, label: v })), label, onChange);
    }
    const text = isEmptyValue(value) ? "" : String(value);
    if (op === "eq" || op === "contains") {
      return field(
        this.hass,
        { select: { options: suggestions, custom_value: true, mode: "dropdown" } },
        text,
        label,
        onChange
      );
    }
    return field(this.hass, { text: {} }, text, label, onChange);
  }

  private _multi(
    value: unknown[],
    options: { value: string; label: string }[],
    label: string,
    onChange: (value: string[]) => void
  ): TemplateResult {
    return field(
      this.hass,
      { select: { options, multiple: true, custom_value: true, mode: "dropdown" } },
      value.map(String),
      label,
      onChange
    );
  }

  static styles = [
    sharedStyles,
    css`
      .rule {
        display: grid;
        gap: 8px;
        padding-bottom: 12px;
        margin-bottom: 12px;
        border-bottom: 1px solid var(--divider-color);
      }
      .operator select {
        width: 100%;
      }
      .or {
        margin: 8px 0;
        text-align: center;
        color: var(--secondary-text-color);
        font-size: 0.875rem;
      }
      .add {
        margin: 12px 0;
      }
    `,
  ];
}

# Easy Entities Card

A Home Assistant dashboard card that finds entities with rules, lets you exclude them with one click, and groups them by area. Everything is set from the visual editor, in English or Italian.

It is inspired by [auto-entities](https://github.com/thomasloven/lovelace-auto-entities), but shares no code or configuration with it.

![Editor with the filters on the left and the live preview on the right](docs/editor.jpg)

## What it does

- **Filters** by type, area, floor, label, device, integration, device class, category, name, ID, state, attribute or last change. The same rules include and exclude, and excluding always wins.
- **Attributes**: match when an attribute exists, is missing, is empty, or has a certain value (equal, one of, contains, greater, less, `*` patterns). Lists and nested values work too.
- **Live list** of what was found. One click excludes an entity, and excluded ones stay listed with the reason and a way back.
- **Cards**: one card per entity, with a different card for each type or for a single entity, or one list card per group. Custom cards work as well.
- **Groups** by area, floor, type, label or device. You choose the order, hide groups, and get a count and a button to turn the group off.
- **Toolbar** on the card, with search and All / On / Unavailable buttons.
- **Hide in all these cards**: adds the label `easy_entities_hide` to an entity in Home Assistant. Every Easy Entities Card then skips it. Needs an administrator.

| On the dashboard | Rules from attributes |
| --- | --- |
| ![Lights grouped by area next to a list card](docs/dashboard.jpg) | ![Attributes of an entity, each with a menu to create a rule](docs/attributes.jpg) |

## Installation

Needs Home Assistant 2026.6 or later.

**HACS / Marketplace**: add `https://github.com/davidedz/EasyAutoEntities` as a custom repository of type *Dashboard*, then install it.

**By hand**: download `easy-entities-card.js` from the [latest release](https://github.com/davidedz/EasyAutoEntities/releases), copy it to `config/www/`, and add `/local/easy-entities-card.js` as a *JavaScript module* in the dashboard resources.

Then add **Easy Entities Card** to a dashboard.

## YAML

The editor writes this for you.

```yaml
type: custom:easy-entities-card
include:                 # groups: one is enough. Rules in a group: all must match
  - rules:
      - { type: domain, value: [light, switch] }
      - { type: area, value: [garage], negate: true }
entities: [sensor.extra] # always included
exclude:                 # always wins
  entities: [light.router_led]
  groups:
    - rules:             # light groups, which have the entity_id attribute
        - { type: domain, value: [light] }
        - { type: attribute, name: entity_id, op: exists }
    - rules:
        - { type: attribute, name: battery_level, op: gt, value: 20 }
group:
  by: area               # none, area, floor, domain, label, device
  order: [living_room, kitchen]
  header: { turn_off: true, confirm: true }
display:
  mode: each             # each, list
  card: { type: tile }
  by_domain:
    climate: { type: thermostat }
    light:                # any option of the card: taps, features...
      type: tile
      double_tap_action: { action: toggle }
      features: [{ type: light-brightness }]
  # row: { tap_action: { action: toggle } }   # list mode: options for every entity
overrides:
  light.lamp: { name: Lamp, icon: mdi:floor-lamp, pinned: true }
sort: { by: name }
toolbar: { search: true, quick_filters: true }
```

Comparisons (`op`) for `state` and `attribute`: `eq`, `in`, `contains`, `matches`, `gt`, `gte`, `lt`, `lte`. Attributes also have `exists` and `has_value`.

Good to know:

- *Configure*, next to the chosen card, opens its own Home Assistant editor: content, tap, hold and double-tap actions, features. Entities that cannot use a feature, such as a brightness slider on a light that only turns on and off, show a normal tile without it.
- A negated comparison such as "when not equal to X" also matches entities without that attribute. Add an "exists" rule to the same group to leave them out.
- Hidden, configuration and diagnostic entities are left out unless you turn them on.
- The turn off button acts on the entities visible at that moment. It switches off lights, switches and fans unless you choose other types, and it never touches locks, alarms or covers.

## Development

Only Docker is needed.

```sh
docker volume create eec_node_modules
docker run -d --name eec-node -v "$PWD:/app" -v eec_node_modules:/app/node_modules -w /app node:22-slim sleep infinity
docker exec eec-node npm ci
docker exec eec-node sh dev/check.sh        # types, tests, build

docker compose -f dev/docker-compose.yml up -d
docker exec eec-node node dev/seed.mjs http://host.docker.internal:8123
```

The test servers run on `localhost:8123` (latest) and `localhost:8124` (2026.6). The test user is in `dev/seed.mjs`.

## License

MIT

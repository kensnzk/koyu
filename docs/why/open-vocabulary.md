---
title: Extending attributes
mode: explanation
---

# Extending attributes

A room type describes its purpose. Interpreted attributes control processing. Namespaced keys preserve external classifications, identifiers or sensor readings. See [a complete example](../../examples/two-rooms.muro).

## Types are free words

In current muro the second positional argument of `space` is an optional type. Core accepts labels such as `shop`, `corridor`, `shaft`, `room`, `service`, `unit`, `stair`, `ldk` or `hall` without assigning structural meaning.

```muro
grid X 0 2000
grid Y 0 2000
level L1 0 h:2400 slab:150
space /L1/a wumbo X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /out
```

```text
✔ Consistent — 2 spaces / 1 boundary
  Structural consistency only — architectural validity is what koyu validate says, separately
```

## Structural flags and legacy types {#flags}

Older files used the types `exterior` and `void` structurally. In a legacy example the typo `exteriorr` changed gross floor area from 16.20 to 32.40 m². A former spelling check reported the following.

```text
✖ near.muro:line 5: The type exteriorr looks like a misspelling of exterior …
```

Spelling distance also catches valid words such as `road` and `wood` near `void`. Current muro uses [declared keys](../reference/muro/attributes.md) instead.

```muro-part
space /out name:南側道路 road:6000 outside:1
space /L2/hole X1..X2 Y1..Y2 name:吹抜け void:1
```

`outsid:1` triggers [ATT03](../reference/diagnostics/att.md#att03) and `void:2` triggers [ATT02](../reference/diagnostics/att.md#att02). A namespaced `acme.outside:1` carries application data without making the space exterior.

## Attributes come in three tiers

[Attribute tiers](../reference/scope.md#the-three-attribute-tiers) distinguish structural data (paths, regions, levels, endpoints and `kind`), interpreted values (`h`, `w`, `at`, `edge`, `daylight`, `road`, `site` and `style`) and carried values.

Core preserves `acme.sensor`, `bems.temp` and `survey.measured` without interpreting or range-checking their values.

```muro
grid X 0 2000
grid Y 0 2000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:居間 acme.sensor:23 bems.temp:22.5
space /out outside:1
boundary /L1/a /out
```

```text
✔ Consistent — 2 spaces / 1 boundary
  Structural consistency only — architectural validity is what koyu validate says, separately
```

An unknown key without a namespace is an error. This catches mistakes such as `heigh:2400`, `sit:1` and `stiar:N` that would otherwise leave height, site or stair inputs missing.

```muro-bad
grid X 0 2000
grid Y 0 2000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 nmae:居間
space /out outside:1
boundary /L1/a /out
```

```text
✖ att.muro:line 4: /L1/a carries nmae:, which is not in the ledger (check the spelling, or add a namespace if the value is only carried — e.g. acme.nmae:居間)
```

## The type is the room's purpose

A type such as `office`, `stair` or `parking` describes the room. Namespaced attributes can record tenancy, fire compartment and department simultaneously.

```muro
grid X 0 6000
grid Y 0 6000
level L1 0 h:2700 slab:200
space /L1/a office X1..X2 Y1..Y2 name:執務室 lease.category:rentable fire.compartment:C1 dept.name:営業
space /out outside:1
boundary /L1/a /out
```

```text
✔ Consistent — 2 spaces / 1 boundary
  Structural consistency only — architectural validity is what koyu validate says, separately
```

[`koyu stats --by lease.category`](../reference/cli/stats.md) selects one grouping explicitly. There is no default key. Files declaring 1.2 or earlier retain the single `use` value. Muro 1.4 retires it ([VER07](../reference/diagnostics/ver.md#ver07)).

Comparable IFC concepts include space classification (OmniClass table 13, Uniclass SL), membership in multiple `IfcZone` groups and building occupancy in `Pset_BuildingCommon.OccupancyType`.

## Selection by a rule {#rule-selection}

Set `daylight:1` to include a windowless bathroom in daylight measurements.

```muro
grid X 0 2000
grid Y 0 2000
level L1 0 h:2400 slab:150
space /L1/bath wet X1..X2 Y1..Y2 name:浴室 daylight:1
space /out outside:1
boundary /L1/bath /out edge:S t:150
boundary /L1/bath /out edge:E
boundary /L1/bath /out edge:N
boundary /L1/bath /out edge:W
```

```text
  /L1/bath	浴室	window 0.00 m2 / floor 4.00 m2 = no window
1 room in daylight scope — these are numbers, not a verdict (koyu validate applies the rule)
```

Changing `wet` to `bedroom` leaves that selection unchanged. In contrast, [`koyu.schematic.access.parking`](../reference/validate/access.md) selects `parking` and `ramp` by type. These are [profile choices](three-domains.md).

Use a boundary for shared properties, a supplied coordinate for a measured position and composition for competing edits. Keep assessments in validation and graphic conventions in drawing.

---
title: The three tiers of attribute
mode: reference
---

# The three tiers of attribute

Write `key:value` on the appropriate element. See [line syntax](lines.md) and [a complete example](../../../conformance/cases/syntax-attributes-use-zone-space/main.muro).

```text
/L1/a carries nmae:, which is not in the ledger (check the spelling, or add a namespace if
the value is only carried — e.g. acme.nmae:Room)
```

Unknown keys such as `heigh:2400`, `sit:1` and `stiar:N` trigger [ATT03](../diagnostics/att.md#att03). Find the element in the [key tables](#the-ledger-element-by-element), then check [inheritance and overrides](#inheritance-and-override).

## The three tiers

- Structural keys become fields at parse time. For example, a nonnumeric boundary `t:` stops parsing with `The attribute t is written as a number`.
- Interpreted values affect processing. A value outside the permitted domain can produce a diagnostic.
- Carried values such as `spec:RC`, `fire:60`, `sound` and `floor` are retained. Use `spec` to name a material, leaving boundary type for topology.

The positional [space type](space.md#type--an-open-vocabulary) is a label outside the attribute table. A validation rule can select spaces by this label.

## Namespace syntax {#the-ledger-lists-what-may-be-written-not-what-core-reads}

A declared key can be carried. Other application keys must match the [namespace pattern](../api/functions.md#vocabulary). Start with a lowercase letter. Use lowercase letters, digits, underscores and hyphens, with at least one dot and no empty segments.

```muro-part
space /L1/a room X1..X2 Y1..Y2 acme.sensor:23 bems.temp:22.5 survey.measured:2026-03-11
```

| Written | Result |
|---|---|
| `acme.sensor:23`, `bems.temp:22.5` | Carried |
| `Acme.sensor:23`, `acme.Sensor:23` | ATT03 for an uppercase letter |
| `sensor:23`, `nmae:Room` | ATT03 for an unknown key with no namespace |

`acme.uid:` has no effect on identity. A dot by itself does not make a key valid.

## The three shapes a value check takes

Interpreted values that do not match the type the ledger sets become diagnostics. **A value that was written and not interpreted is never quietly dropped to a default.**

| Code | What it says | Example |
|---|---|---|
| `ATT01` | a key requiring a positive number got a non-number, zero, or a negative | `h on /L1/a is written as a positive number: h:0` |
| `ATT02` | a value outside a fixed vocabulary | `ceiling on /L1/a is one of 0 / 1: ceiling:2` |
| `ATT03` | a key not in the ledger and not namespaced | see above |

A few keys are guarded by their own diagnostics — `daylight` by `DAY01`, the direction of a vertical circulation by `RUN02`, `form` by `RUN05`.

```text
daylight is either 1 (in scope for the daylight check) or 0 (out of scope): /L1/b carries daylight:yes
site on zone /L1 is one of 0 / 1: site:yes
style on door (/L1/a | /L1/b) is one of hinged / sliding / auto / hinged-double / hinged-unequal / sliding-double / sliding-bypass / auto-single / auto-double / entrance / gate-hinged / gate-hinged-double / gate-sliding / rolling-shutter / overhead / fixed / projecting / curtain-wall: style:swing
turn on /L1/b is one of R / L: turn:X
```

## The ledger, element by element

Import the machine-readable dictionary from `@kensnzk/koyu/schema.json`.
`attributes` groups keys by declaration and tier. `placements` describes
choices validated separately from the generic attribute checks, including
the allowed `type` values for boundaries, roofs and foundations. `rows`
gives the domains of closed structural fields and `requiredFields` lists
mandatory keys on those rows. A range with `integer: true` has inclusive
`min` and `max` bounds, as in [flight risers](vertical-circulation.md#named-flights-and-landings).
`joints` lists readable dimensions, writable
dimensions and replacement views by target. `drawing` describes the separate
sheet entry. `canonical.records` and `canonical.nested` list the keys in
[canonical JSON](../json/schema.md). A listed key can have further placement
and version constraints. The dictionary alone cannot validate a building.

**The ledger is closed per element.** `uid` may be written on `space` and `zone` and nowhere else — on a `boundary` it is `ATT03`.

### space

| Key | Tier | Value | Meaning |
|---|---|---|---|
| `level` | structure | a level name | states the level explicitly. Defaults to the first path segment |
| `cell` | structure | semicolon-separated grid intersections | outer room perimeter, in corner order (see [space and inner perimeters](space.md#grid-intersection-cells)) |
| `w` | structure | a positive integer in mm, or `rest` | the dimension of a band member. **Cannot be written on a `space` outside a band** |
| `outside` | interpreted | `0` / `1` | outside the building. **May have no region.** Not counted in floor area |
| `void` | interpreted | `0` / `1` | a void. Having no floor it is not counted in floor area, and is not passable |
| `h` | interpreted | positive number, mm | ceiling height. Defaults to the level's `h` |
| `ceiling-z` | interpreted | level reference | [underside elevation](paths.md) |
| `detail` | interpreted | [detail name](detail.md) | selects the ceiling height in place of `h` |
| `use` | interpreted | free | **Retired after muro 1.2.** A file declaring 1.3 or later that writes it is [VER07](../diagnostics/ver.md#ver07); write a namespaced key of your own instead |
| `road` | interpreted | positive number, mm | the width of an `outside:1` — the mark of a road. Read when frontage is derived |
| `daylight` | interpreted | `0` / `1` | `1` includes the space in daylight measurements. Omitted or `0` excludes it. No inheritance |
| `ceiling` | interpreted | `0` / `1` | `0` means no ceiling is built |
| `uid` | interpreted | an opaque token | persistent identity across renames. Not digits alone, no whitespace |
| `name` | interpreted | free | display name |
| `stair` | interpreted | `N` / `E` / `S` / `W` / `path` | direction or [named route](vertical-circulation.md#named-flights-and-landings) |
| `ramp` `escalator` | interpreted | `N` / `E` / `S` / `W` | a vertical circulation. The value is the direction of travel going up |
| `lift` | interpreted | `1` | a lift. It has no direction |
| `form` | interpreted | `straight` / `return` | whether the run turns back |
| `turn` | interpreted | `R` / `L` | which way it turns |
| `entry` | interpreted | positive number, mm | depth of the boarding floor |
| `flights` | interpreted | two transverse grid ranges | [return stair flight spans](vertical-circulation.md) |
| `arrival-at` | interpreted | longitudinal grid reference | upper end of a [returning stair flight](vertical-circulation.md#an-independent-arrival-line) |
| `landing` | interpreted | positive number, mm | depth of the intermediate landing |
| `riser` | interpreted | positive number, mm | the maximum riser |
| `tread` | interpreted | positive number, mm | the target tread |
| `lane` | interpreted | positive number, mm | the width of one unit or lane |
| `slope` | interpreted | positive number | the denominator of the permitted slope (`slope:6` = up to 1/6) |
| `floor` | carried | free | floor finish |
| `spec` | carried | free | the name of the thing |

### zone

| Key | Tier | Value | Meaning |
|---|---|---|---|
| `name` | interpreted | free | display name |
| `use` | interpreted | free | **Retired after muro 1.2**, as on `space` |
| `site` | interpreted | `0` / `1` | marks the site aggregation |
| `area` | interpreted | positive number, m² | the declared (surveyed) site area, reconciled against the derived one |
| `uid` | interpreted | an opaque token | same rule as space |

### boundary

| Key | Tier | Value | Meaning |
|---|---|---|---|
| `type` | structure | `wall` / `open` / `stair` / `shaft` / `void` | the topology of the relation |
| `t` | structure | positive number, mm | wall thickness, split about the centreline |
| `air` | structure | `0` / `1` | `1` = there is a thing, but it blocks neither air nor light (a railing, a fence) |
| `edge` | structure | `N` / `E` / `S` / `W` | narrows the segments to one face seen from the a side |
| `h` | interpreted | positive number, mm | top height of an `air:1` boundary |
| `name` | interpreted | free | display name |
| `spec` | carried | free | the name of the thing (RC, LGS, curtain wall, railing…) |
| `fire` | carried | free | fire rating |
| `sound` | carried | free | acoustic rating |

### door / window / opening asset

**A door asset is read against the opening ledger.** That is deliberate: there must be no attribute that an asset can carry and an opening cannot.

| Key | Tier | Value | Meaning |
|---|---|---|---|
| `detail` | structure | [detail name](detail.md) | on a door or window [type or placement](asset.md#local-details-on-a-type-or-placement), supplies width, height and vertical position |
| `scope` | structure | `opening` / `both` | apply only the opening or also check the ceiling at this [detail instance](detail.md) |
| `insert` | structure | `left` / `right` | place the local profile on a full section crossing, positive x on this side of the segment |
| `w` | structure | positive number, mm | width, required unless supplied by an asset or detail |
| `h` | structure | positive number, mm | height |
| `at` | structure | a `0..1` ratio | centre |
| `from-start` `from-end` | structure | nonnegative mm | gap to the near edge |
| `edge` | structure | `N` / `E` / `S` / `W` | picks a face when there are several segments |
| `hinge` | structure | `N` / `E` / `S` / `W`, or `L` / `R` from muro 1.8 | [jamb or retraction side](door.md#hinge--which-jamb-it-hangs-on) |
| `swing` | structure | `a` / `b` | which side it opens toward |
| `style` | interpreted | `hinged` / `sliding` / `auto` / `hinged-double` / `hinged-unequal` / `sliding-double` / `sliding-bypass` / `auto-single` / `auto-double` / `entrance` / `gate-hinged` / `gate-hinged-double` / `gate-sliding` / `rolling-shutter` / `overhead` / `fixed` / `projecting` / `curtain-wall` | the opening presentation shown in plan |
| `panels` | interpreted | positive number | equal curtain-wall panel count; OPN10 requires a whole number and `style:curtain-wall` on a window |
| `name` | interpreted | free | [unique within the boundary](door.md#attribute-tiers), excluding the referenced type's name |
| `sill` | interpreted | nonnegative mm from muro 2.0 | bottom above the host level, carried in earlier versions |
| `spec` `fire` | carried | free | |

The `style` row is the vocabulary shared by doors, windows and their assets. The door and window
tables state which known operations apply to each kind; a known operation on the wrong kind is
OPN09, while a word outside this row is ATT02.

### component asset

| Key | Tier | Value | Meaning |
|---|---|---|---|
| `w` | interpreted | positive number, mm | physical extent along the unrotated model X axis |
| `d` | interpreted | positive number, mm | physical extent along the unrotated model Y axis |
| `plan-svg` | interpreted | relative path | plan artwork, resolved from the layer that supplied the value |
| `name` | interpreted | free | display name of the component type |
| `category` | carried | free | classification only; never selects drawing or behaviour |
| `spec` | carried | free | specification carried without interpretation |

### area / seg / column

| Element | Structure | Interpreted | Carried |
|---|---|---|---|
| `area` | `cell` `path` | `name` `asset` `align-x` `align-y` `offset-x` `offset-y` `rotate` `floor-z` `ceiling-z` | `floor` `spec` |
| `seg` | `w` `at` `from-start` `from-end` `edge` | `name` | `spec` `fire` `sound` |
| `column` | `d` `x` `y` `at` `frame` | `name` | `spec` |

### Grid and structural member fields

| Element | Structural keys |
|---|---|
| `level` | `h` `slab` `pitch` `underground` |
| `grid Y` | `slope` |
| `frame` | `at` `angle` and two station lists keyed by the frame's family letters |
| `roof` | `level` `type` `eave-z` `high-z` `slope` `rise` `ridge-axis` `cover` `t` |
| `section` under an explicit column | `w` `d` |
| `beam` | `level` `from` `to` `w` `d` `top` |
| `foundation` | `level` `type` `at` `frame` `from` `to` `w` `d` `t` `top` |

[Beam and foundation geometry](members.md) specifies the combinations each kind accepts.

### Fields on closed rows

Each row below has structural fields. The parser consumes them on that row.
Extra keys, including namespaced keys, would have nowhere to be stored.
The owner names in the first column also select the row in `attrSpec`.

| Owner | Structural keys | Row and context |
|---|---|---|
| `boundary.line` | `z` | [Elevation of a wall station](paths.md) |
| `bind opening` | `width` `bottom` `top` | [Bound opening](detail.md) from a difference of x coordinates and two y coordinates |
| `bind ceiling` | `height` | [Ceiling ordinate](detail.md) |
| `detail.use` | `at` | [Standalone section placement](detail.md#standalone-parts) at a named point |
| `detail.use` | `angle` | Counterclockwise rotation in degrees |
| `detail.use` | `mirror` | Negate the local `x` or `y` coordinate before rotation |
| `attach` | `at` `on` `face` `area` `edge` `offset` `to` `count` `angle` `span` `scope` | [Host coordinates](detail.md#host-coordinates) |
| `boundary.attach` | `at` `span` `scope` `room` `area` `edge` `corner` `roof` `member` | [Wall connection](detail.md#wall-connections) at a fraction along an edge |
| `stair.attach` | `at` `on` `side` `scope` | [Connection](detail.md) at named stair locations |
| `flight` | `width` `risers` | [Clear width or width stations and riser count](vertical-circulation.md) |
| `landing` | `z` | [Landing level reference](vertical-circulation.md) |
| `construction` | `waist` `rail` `post` `wall` `curb` `clearance` `side` | [Optional stair construction](vertical-circulation.md#optional-stair-construction) |

### level holds no attribute dictionary

The structural fields of `level` are closed even to namespaced keys.

```text
level carries undergound:, which is not in the ledger (level reads h / slab / pitch / underground)
level carries acme.x:, which is not in the ledger (level reads h / slab / pitch / underground)
```

Everything a level holds is a typed field, so there is no attribute dictionary to put a leftover key in. A leftover would vanish without a trace in the machine format — so unless it is refused here, `undergound:1` quietly becomes an above-ground storey.

### origin holds no attribute dictionary either

**[`origin`](origin.md) takes exactly `epsg`, `easting`, `northing`, `elevation` and `vertical`**, for the same reason and with the same consequence.

```text
origin carries eastign:, which is not in the ledger (origin reads epsg / easting / northing / elevation / vertical)
```

| Key | Tier | What it holds |
|---|---|---|
| `epsg` | structure | The EPSG code of a projected coordinate reference system. **Not resolved** — koyu checks only that it is a whole positive number |
| `easting` | structure | The easting of `x = 0`, **in metres**. Written with `northing` |
| `northing` | structure | The northing of `y = 0`, **in metres**. Written with `easting` |
| `elevation` | structure | The height of `z = 0`, **in metres**. Written with `vertical` |
| `vertical` | structure | The EPSG code of the vertical CRS `elevation` is measured in |

Metres are the one exception to millimetres in the whole notation, because these are not lengths inside the model — they are a point in a foreign frame. [`azimuth`](origin.md#azimuth) takes no `key:value` at all, so it has no ledger entry.

## Inheritance and override

**There are exactly three paths along which an attribute travels between elements.**

### A zone hands a key down to the spaces beneath it

[`effectiveAttr`](../api/functions.md#model) reads the key on the space first, then on the deepest ancestor zone that declares it. If neither supplies the key it returns `undefined`.

Each caller chooses a key, for example [`koyu stats --by`](../cli/stats.md), MCP `model_summary` or a validation rule. A space can belong to several groupings at once.

```muro
muro 2.1.0
name Inherited attributes
grid X 0 4000 8000
grid Y 0 4000
level L1 0 h:2400 slab:150
zone /L1/A name:Type-A lease.category:exclusive fire.compartment:c3
space /L1/A/ldk  ldk  X1..X2 Y1..Y2 name:LDK
space /L1/A/hall hall X2..X3 Y1..Y2 name:Hall lease.category:common
space /out outside:1
boundary /L1/A/ldk /out
boundary /L1/A/hall /out
```

Ask for both groupings — `koyu stats --by lease.category --by fire.compartment` — and the last two lines of the totals are these.

```text
By lease.category: exclusive 16.00 m2 (50.0%) / common 16.00 m2 (50.0%)
By fire.compartment: c3 32.00 m2 (100.0%)
```

`/L1/A/ldk` received `exclusive` from the zone without writing it; `/L1/A/hall` overrode it with its own `common`. Neither wrote `fire.compartment`, so both fall in the compartment the zone names.

### `floor` overrides space → area, and `spec` overrides boundary → seg, over an interval

`area` and `seg` are **segmentations that are not counted.** They carry a region or an interval, and the attributes that differ only there.

```muro-part
space /L1/ldk ldk X1..X2 Y1..Y2 floor:Oak
  area X1..X1+1800 Y1..Y1+1800 name:Entry floor:Tile

boundary /L1/ldk /L1/corridor spec:LGS
  seg w:1800 at:0.5 spec:Reception-glass
```

**This is an override over an interval — not composition, not inheritance.** The value of the segmentation is read for its region or its interval, and the parent's value is read outside it. Segmentations affect neither area nor room count nor the graph; only spaces and boundaries are counted.

### Nothing else travels

The flow from an asset to an opening looks like an exception. **An asset's attributes become the opening's defaults, and attributes written on the opening line override them.** That is not inheritance but a reference — a way to keep a bundle of default values in one place. A `name` inherited from an asset is the name of a type, not a claim about that opening's identity: hanging the same product twice on one wall is ordinary design.

For [effective height](space.md#interpreted), a space can supply `ceiling-z:`, a ceiling profile, a detail or its own `h:`. Otherwise koyu uses the level’s `h:`. If the height remains unknown, an indoor space with a region and a known level has no derived ceiling and triggers [SUF01](../diagnostics/suf.md#suf01) in building mode. A floor can still be generated. Voids, exterior and semi-outdoor spaces are exempt.

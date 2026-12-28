---
title: asset — a reusable opening or component type
mode: reference
---

# asset — a reusable opening or component type

The `asset` fragments omit surrounding declarations. See [a complete example](../../../conformance/cases/syntax-asset-example/main.muro).

```text
asset <name> door|window|component [key:value...]
```

An `asset` is **a reusable definition**. Door and window assets supply defaults to an
[opening](door.md). A component asset supplies a physical plan footprint and a reference to plan
artwork for furniture, sanitary fixtures and equipment.

```muro-part
asset SD1 door   w:800  h:2000 style:sliding name:片引き戸
asset W1  window w:2600 h:2200 sill:0        name:掃き出し窓
```

The first positional argument is the name. The second selects the reference contract.

| Kind | Referenced by | What the definition supplies |
|---|---|---|
| `door` | an indented `door` | opening defaults |
| `window` | an indented `window` | opening defaults |
| `component` | `asset:` on a named [`area`](area.md) | fixed plan dimensions and plan SVG artwork |

In muro 1.9 an opening asset can supply one [wall position](door.md#at--where-along-the-segment).
An instance that gives its own ratio or end gap replaces the entire position.

## The reference is the first token of the opening

The **first token on the opening line that is not a `key:value`** is read as an asset name.

```muro-part
boundary /home/ldk /home/hall1 t:120 spec:LGS
  door SD1 edge:E hinge:S swing:b
```

The asset's attributes become the defaults, and **the instance's attributes override them**.

In muro 2.0.0 the type must be available at the reference. Its final defaults
come from the [strongest layer](composition.md), including an `over asset`
after a placement. Values written on the placement or set by `=` survive a
type change even when they equal the earlier default. For example, changing
a 900 mm door type to 1100 mm widens `door D` and leaves `door D w:900`
at 900 mm. Through muro 1.9 a placement keeps the defaults in effect when
the reader reaches it.

```muro
muro 2.1.0
unit mm
grid X 0 3600 7200
grid Y 0 4500
level L1 0 h:2400 slab:150
asset D1 door w:900 h:2100 style:hinged name:玄関ドア
space /L1/a room X1..X2 Y1..Y2 name:室
space /out name:外部 outside:1
boundary /L1/a /out t:150
  door D1 w:1200 edge:S name:大扉
```

The composed opening comes out like this. `h` and `style` flowed in from the asset; `w` and `name` were replaced by the instance.

```json
{
  "kind": "door",
  "ref": "D1",
  "w": 1200,
  "h": 2100,
  "at": 0.5,
  "edge": "S",
  "attrs": {
    "name": "大扉",
    "style": "hinged"
  }
}
```

The reference itself (`ref`) survives into the canonical JSON, and so does the asset definition, under `assets`. **Assets do not disappear in composition** — their values are baked into the opening and their provenance is kept.

## Local details on a type or placement

In muro 2.0.0 a door or window asset can supply a default [detail](detail.md).
A placement can select a detail for that occurrence. Both retain the asset
reference. In the following excerpt `Entry` and `Bay` are opening details
declared earlier.

```muro-part
asset Pair door w:1800 h:2350 style:sliding-double
asset W window detail:Bay style:fixed
boundary /L3/e /L3/spine t:180
  door Pair name:E3 detail:Entry insert:right
boundary /L3/mid /out edge:N t:340
  window W name:N3 insert:right
```

The first opening uses the operation of `Pair`. In muro 2.0 and 2.0.0,
`Entry` must match the type's width of 1800 mm and height of 2350 mm.
In muro 2.1.0, `Entry` sets the final dimensions. A difference from the
type produces [OPN14](../diagnostics/opn.md#opn14). A door starts at
floor level in all three versions. The second opening takes its width,
sill and head from `Bay`.

Put `scope` and `insert` on the opening placement only. A component
cannot take an opening detail.

In muro 2.1.0 the selected detail can read [placement and type inputs](detail.md#opening-projections).
The placement supplies each of `w`, `h` and `sill` before the type.
The binding sets the final dimensions.

The following dimension rules apply to muro 2.0 and 2.0.0.

- Every `w`, `h` or `sill` stated on the type must equal the corresponding
  bound dimension. A type with only a detail can omit all three.
- A different detail on the placement must agree with the type's default
  detail on all three dimensions. The host geometry may differ.
- Omit all three dimensions on a detail-bound placement.

## Door and window attributes

The [opening ledger](door.md) also applies to types with the placement
restrictions above.

| Attribute | Tier |
|---|---|
| `w` `h` `at` `edge` `hinge` `swing` | structure |
| `style` `panels` `name` | interpreted |
| `detail` | opening detail from muro 2.0.0 |
| `sill` | bottom above the host level in mm from muro 2.0.0 |
| `spec` `fire` | carried |

A key outside the ledger needs a namespace containing a dot.

```text
✖ asset D1 carries finish:, which is not in the ledger (check the spelling, or add a namespace if the value is only carried — e.g. acme.finish:塗装)
```

## Reference errors

**A mismatched kind stops.** A window asset cannot be used as a door.

```text
✖ The asset W1 is a window (it cannot be used as a door)
```

**An undefined reference stops.** A misspelling never slips through as "a leading token that happens not to be an asset name".

```text
✖ Undefined opening asset: SD9
```

**A duplicate name stops** — within one file and across layers stacked by `import` alike. The message reads `Duplicate asset name: D1`, followed by the provenance (file and line) of the one already seen.

An asset's opening presentation is checked at the declaration too. A door asset cannot carry a
window-only style (OPN09), and `panels:` must describe a whole-count curtain-wall window (OPN10).
An unchanged instance does not repeat the asset's diagnostic.

## Component assets

```muro-part
asset WC component w:700 d:1200 plan-svg:./svg/wc.svg category:sanitary name:Water-closet

space /L1/wc wc X1..X2 Y1..Y2
  area X1+300..X2-300 Y1+300..Y2-300 name:wc-fixture asset:WC align-y:max
```

`w:` is the physical extent along the component's unrotated model X axis. `d:` is its extent
along model Y. Both are millimetres and required. `plan-svg:` is a relative path, resolved from
the layer that supplied its effective value. `name:` is the type's display name. `category:` and
`spec:` are carried and never select artwork, dimensions or behaviour.

The SVG bytes do not enter `Model`, canonical JSON or [`Form`](../form/index.md). The reference
and the physical dimensions do. `koyu plan` reads the resource only while drawing. The TypeScript
drawing API takes the bytes in `PlanOptions.componentSvgs`; Node callers can obtain that map with
`componentSvgFiles(model)` from `@kensnzk/koyu/node`.

The drawing refuses a resource instead of approximating it when the file has no positive
`viewBox`, its aspect ratio disagrees with `w:d`, or it contains active or external content. The
accepted SVG is embedded as an isolated image, so its internal `defs`, masks, clip paths and IDs
cannot collide with those of the plan sheet.

Component assets are not stretched to their host area and are not auto-rotated. Placement is the
contract of the named area; see [area](area.md).

## The standard plan library

The package ships `assets/plan/library.muro` with original furniture, sanitary-fixture and
appliance SVGs. `assets/plan/catalog.muro` places every entry once and is the review sheet; the
library file itself is the asset ledger, so no second list of identifiers is maintained here.

```muro-part
import ./assets/plan/library.muro
```

Use a relative path appropriate to the building's entry file. The same files are available from
the package data subpath `@kensnzk/koyu/assets/*`.

![Every component in the standard plan library](../../img/component-assets.svg)

## An asset's name is the name of a type

The `name` in `asset W1 window … name:掃き出し窓` is **the name of a type of leaf**, not of an individual. So hanging the same asset twice on one wall does not collide.

```muro
muro 2.1.0
unit mm
grid X 0 7200
grid Y 0 4500
level L1 0 h:2400 slab:150
asset D1 door w:900 h:2100 name:片開き戸
space /L1/a room X1..X2 Y1..Y2 name:室
space /out name:外部 outside:1
boundary /L1/a /out t:150 edge:S
  door D1 at:0.25
  door D1 at:0.75
boundary /L1/a /out edge:E
boundary /L1/a /out edge:N
boundary /L1/a /out edge:W
```

`check` comes back green. An opening's identity comes from a `name` unique inside its boundary, but **only a name written on the opening's own line counts as a claim** — the same value inherited from a referenced asset is not one. Write `name:D9` on both and it collides then, and only then.

```text
✖ Duplicate opening name within boundary /L1/a | /out: D9 — the name is what identifies it inside its container
```

## Keep them in their own file

The standard practice is to keep the asset set in its own layer and stack it with `import`.

```muro-part
import ./assets.muro
```

A layer is composed once, so a double `import` and a cycle are both idempotent.

## Neighbouring pages

- [door](door.md) / [window](window.md) — boundary-hosted asset references
- [area](area.md) — space-hosted component placement
- [boundary](boundary.md) — the relation openings sit on
- [koyu check](../cli/check.md)

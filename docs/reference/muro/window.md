---
title: window — the opening that brings in light
mode: reference
---

# window — the opening that brings in light

The `window` fragments omit surrounding declarations. See [a complete example](../../../conformance/cases/syntax-window-w-h/main.muro).

```text
boundary /pathA /pathB …
  window [AssetName] [w:1650] [h:1100] [detail:A] [at:… | from-start:… | from-end:…] [edge:…] [hinge:…] [swing:…] [style:…] [panels:…] [name:…] [sill:…]
```

A `window` is written **one level of indentation** under a [boundary](boundary.md). How its position is written — a centre ratio or a gap from one end, choosing a side with `edge` — follows exactly the same rules as a [door](door.md).

A window adds no passage to the route graph. Its resolved dimensions
determine whether it contributes to [daylight](../cli/light.md).

## Window width and height {#write-both-w-and-h}

| Source of dimensions | Effect |
|---|---|
| Ordinary placement | Supply `w` in millimetres on the window or its [type](asset.md). Missing width stops parsing. |
| No height on the window or its type, no detail | `window w:1650` passes the dimension check. The form uses 1200 mm for height. The daylight calculation omits this window. |
| [Detail binding](detail.md#opening-projections) | `window detail:A` uses the bound width, sill and head. In muro 2.1.0 you can supply `w`, `h` and `sill` as inputs on the placement. Each overrides the corresponding type input. The binding determines the final dimensions. For a projected opening, [OPN14](../diagnostics/opn.md#opn14) warns once per dimension whose final value differs from a written type or placement value. |

For a window without a detail, supply `h` on the placement or its type
to include the window in a daylight calculation. In muro 2.0 and 2.0.0,
omit dimension inputs on a detail-bound placement.

```muro
muro 2.1.0
name 窓の書き方
unit mm

grid X 0 6000
grid Y 0 4000
level L1 0 h:2700 slab:200

space /L1/a room X1..X2 Y1..Y2 name:居室 daylight:1
space /out name:外部 outside:1

boundary /L1/a /out t:150 edge:S
  window w:1650 h:1100 sill:900 name:腰窓
boundary /L1/a /out t:150 edge:N
  window w:2600 h:2200 name:掃き出し窓
boundary /L1/a /out t:150 edge:E
  door w:900 h:2100 name:出口
boundary /L1/a /out t:150 edge:W
```

```text
  /L1/a	居室	window 7.54 m2 / floor 24.00 m2 = 1/3.2
```

Drop `h:1100` from the low window and the number falls from 7.54 to 5.72.

```text
  /L1/a	居室	window 5.72 m2 / floor 24.00 m2 = 1/4.2 ⚠ windows without h: are not counted
```

`koyu check` stays green. What puts it into words is validation, under the rule **`koyu.schematic.daylight.unknown`** (caution).

```text
⚠ [koyu.schematic.daylight.unknown] win.muro:line 9: Window area is not fully counted: /L1/a has a window without h: (write h: on it)
```

**It does not say "there is not enough window"; it says "the count is not complete".** The report is that the source does not carry enough to answer the question either way.

## Default sill height

Without an explicit sill or a detail binding, a window has a head height of 2000 mm above the level. Subtract the height to find the sill.

| Written | z range of the opening (above FL) |
|---|---|
| `window w:1650 h:1100` | 900 … 2000 |
| `window w:2600 h:2200` | −200 … 2000 |
| `window w:1650` (no `h`) | 800 … 2000 (default height 1200) |

The 900mm sill on the first line is written nowhere. **It is what 2000 − 1100 leaves.** And as the second line shows, take `h` above the lintel height and the bottom of the opening falls below the floor. If you want a full-height window, choose `h` knowing that the difference from the lintel height is what does the work.

From muro 2.0.0 an explicit `sill` sets the bottom above the level in mm.
The top is the bottom plus the height. Omit the sill for the default
head alignment. In muro 1.9 and earlier the sill is carried.

For a [typed detail](asset.md#local-details-on-a-type-or-placement),
see [window width and height](#write-both-w-and-h) for the placement
rules and [opening projections](detail.md#opening-projections) for binding inputs.

## style — the window plan presentation

Every window keeps the same base mark in plan: the wall's two face lines continue through the
opening, unfilled. They are not joined at the jambs and there is no glazing centre line. The
operation is added over that frame.

| Written | What is added to the frame |
|---|---|
| no `style:` | nothing — a general window |
| `fixed` | a short fixed-window centre mark |
| `sliding` | one sliding sash and its storage guide |
| `sliding-double` | two sashes meeting at the centre, with guides to both sides |
| `sliding-bypass` | two overlapping sashes |
| `hinged` | one leaf and its swing arc |
| `hinged-double` | two equal leaves and their swing arcs |
| `projecting` | the projecting sash and its two returns |
| `curtain-wall` | thin divisions at the explicitly written equal panel boundaries |

`hinge:` names the jamb or storage side and `swing:` names the side on which the operation is
shown, by the same rules as a [door](door.md). No style is inferred from the window name, width or
asset identifier.

### Curtain walls keep schematic detail schematic

```muro-part
asset CW4 window w:6400 h:2600 style:curtain-wall panels:4 name:Curtain-wall-four-panel
```

A curtain wall keeps the same two unfilled face lines as every window and adds one thin transverse
line at each interior panel boundary. The example has four equal panels and therefore three marks.
The marks state facade division at general-plan scale; they do not reproduce a manufacturer's
mullion profile.

`panels:` is source data. No count or pitch is inferred from the width, name or asset identifier.
Omitted, it is one, so no interior division is added. The value must be a positive whole number and
may be written only on a window with `style:curtain-wall`; otherwise OPN10 is an error. An asset is
the usual place to keep a repeated facade type's width, height, style and panel count together.

![A four-panel curtain wall in a schematic plan](../../img/curtain-wall.svg)

Automatic-door, entrance, gate, shutter, overhead and unequal hinged operations are door-only.
Writing one on a window is OPN09 (error). A word outside the complete opening-presentation vocabulary
is ATT02 instead.

## The daylight coefficient

`light` looks only at **spaces with a region that carry `daylight:1`**. Nothing is inferred from the type — write `room` or write `bedroom`, and without the declaration the space is out of scope.

Effective window area is discounted by **what lies beyond the window**.

| What the window faces | Coefficient |
|---|---|
| the outside (`outside:1`) | 1.0 |
| semi-outdoor with a space above it (under a balcony, under an eave) | 0.7 |
| semi-outdoor open to the sky (a garden, a top-floor balcony) | 1.0 |
| anything else (indoors to indoors) | 0 — not counted |

Whether a space is semi-outdoor, and whether it is covered from above, are both derived rather than declared. A space with a region that meets the outside across an `open` or `air:1` boundary is semi-outdoor.

The judgement itself — effective window area ≥ floor area ÷ 7 — is passed by `koyu validate` under **`koyu.schematic.daylight.ratio`** (violation), not by `check`. It is a rough early warning with no correction factor applied, and it looks at neither use-class proportions nor which buildings the rule applies to. Where the 1/7 lands is decided by the author, in choosing where to write `daylight:1`.

## Attribute tiers

| Attribute | Tier |
|---|---|
| `w` `h` `at` `edge` `hinge` `swing` | structure |
| `style` `panels` `name` | interpreted |
| `sill` | bottom above the host level in mm from muro 2.0.0 |
| `spec` `fire` | carried |

A window uses the same ledger as a door. `hinge`, `swing` and `style` may all be written.
Hinged window styles draw their arcs, but a window remains impassable regardless of what is drawn.
A key outside the ledger needs a namespace containing a dot (`acme.glazing:low-e`) or it is ATT03.

## Diagnostics

See [opening diagnostics](../diagnostics/opn.md) for position, clearance and
binding errors and warnings. A window on an `open` boundary triggers
[OPN03](../diagnostics/opn.md#opn03).

## Neighbouring pages

- [boundary](boundary.md) — the relation a window sits on
- [door](door.md) — same rules for position; only this one is passable
- [asset](asset.md) — putting the defaults of a window in one place
- [koyu light](../cli/light.md) — returns the daylight numbers
- [koyu validate](../cli/validate.md) — passes the 1/7 judgement

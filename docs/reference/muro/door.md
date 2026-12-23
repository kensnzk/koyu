---
title: door — the opening you pass through
mode: reference
---

# door — the opening you pass through

```text
boundary /pathA /pathB …
  door [AssetName] w:900 [h:2100] [at:… | from-start:… | from-end:…] [edge:…] [hinge:…] [swing:…] [style:…] [name:…]
```

A `door` is written **one level of indentation** under a [boundary](boundary.md). There is one level only; nothing nests further. The four things that may sit under a boundary are `door`, `window`, `seg` and [`line`](line.md).

A door carries **passage**. A `wall` boundary cannot be passed unless it has at least one door — no number of [windows](window.md) will ever make it passable. `koyu doors` counts doors and nothing else, and every question about escape and circulation goes through them.

## Width and height

| Attribute | Required | Meaning |
|---|---|---|
| `w` | **yes** | width in mm along the segment. A referenced [asset](asset.md) may supply it |
| `h` | no | height in mm |

Without `w` no form can be built, so parse stops there and then.

```text
✖ door requires a width w:(mm) (the asset may supply it)
```

`h` may be left out. **A door starts at the level by default. Its height is `h` if written and 2000 mm otherwise.**

| Written | z range of the opening (above FL) |
|---|---|
| `door w:900 h:2100` | 0 … 2100 |
| `door w:900` | 0 … 2000 |

In muro 2.0.0 a nonnegative `sill` raises an ordinary door bottom above its level. The head moves by the same amount. A [detail](detail.md) can supply the width and height together. Write `door detail:A` or `door D detail:A` with a [matching type](asset.md#local-details-on-a-type-or-placement). Omit `w`, `h` and `sill` on the placement. Its bottom must be at the floor.

In muro 2.1.0 a detail-bound placement may supply dimensions as [inputs to the binding](detail.md#opening-projections). A bound door still starts at floor level.

A wall appears as a run of intervals divided by its openings. Where a door sits there is a hole from the opening bottom to the head, with a spandrel above it. **So long as that rule holds, there is no such operation as painting over a black wall band in the paper colour to fake a hole.**

## at — where along the segment

Choose one position in muro 1.9.

| Written | Meaning |
|---|---|
| `at:0.4` | centre at 40% of the selected segment length, default 50% |
| `from-start:150` | 150 mm from the start to the nearer jamb |
| `from-end:150` | 150 mm from the end to the nearer jamb |

Distances are nonnegative and measured along the segment, including on an inclined wall. The start has the lower X coordinate, or lower Y for a vertical segment. Reversing the order of the spaces leaves this convention unchanged. For a 900 mm opening with `from-start:150` the centre lies 600 mm along the segment. A ratio places the centre as close as possible to the requested position while keeping the opening inside the segment. An end gap is exact. If it leaves too little room, the opening receives `OPN08`.

Through muro 1.8, `at` also accepts grid references.

Where several openings share a segment, their centres must be at least `(w₁+w₂)/2` apart.

```text
✖ Openings overlap (door and door — center to center 720mm < the required 1800mm)
```

## edge — which side

Where one boundary has several segments, use `edge:` to select a side. Exactly one segment must remain. Only muro 1.8 can select a segment by testing a grid position against the candidates.

```text
✖ There is more than one boundary segment; pick an edge with edge:N/E/S/W (/L1/living | /out)
```

The compass is N=+Y, S=−Y, E=+X, W=−X, and it reads **the side as seen from the form of a — the space written first**. An `edge:` on the boundary applies first; an `edge:` on the opening narrows within what is left.

With no segments at all, nothing can be placed (OPN04). Nor can an opening wider than the segment (OPN06 — equal lengths are fine).

## hinge — which jamb it hangs on

In Muro 1.8, stand in the space selected by `swing:` and face the closed door. `hinge:L` selects the left jamb and `hinge:R` selects the right jamb. The same choice follows the wall when its grid frame rotates.

Compass values name the jamb in world coordinates. A horizontal segment accepts W/E and a vertical segment accepts S/N. A diagonal in Muro 1.8 accepts any of the four directions: N selects the higher Y jamb, E selects the higher X jamb. Omission selects the segment's start. In earlier editions a diagonal uses its start jamb.

## swing — which side it opens into

`swing:a` / `swing:b` says whether the door opens toward the a side or the b side of the boundary. **Written nothing, it is "a if a has a region, otherwise b".** This is one of the two things that read [the order in which the boundary was written](boundary.md).

The **direction** it swings is not written. It follows from the component pointing at the centre of the nearest convex piece of the **derived form** of the side it opens into. In Muro 1.8, a door opening into an unbounded `outside:1` space takes its outward normal from the room on the opposite side. Its left and right jambs are read from outside facing the door. The arc is a quarter circle centred on the hinge with a radius equal to the width.

## style — the kind of leaf

| Value | How the plan reads it |
|---|---|
| `hinged` | a swing door (default) — hinge plus a quarter-circle arc |
| `hinged-double` | two equal swing leaves |
| `hinged-unequal` | two swing leaves meeting at two-thirds of the width |
| `sliding` | one sliding leaf — no arc; it retracts toward the hinge side |
| `sliding-double` | two leaves meeting at the centre and retracting to opposite sides |
| `sliding-bypass` | two overlapping leaves inside the opening |
| `auto` / `auto-double` | an automatic double-sliding door; moving leaves park behind fixed sidelights inside the opening |
| `auto-single` | an automatic single-sliding door; its moving leaf parks behind a fixed sidelight inside the opening |
| `entrance` | a general entrance threshold with no claimed leaf operation |
| `gate-hinged` | one hinged gate leaf, with its posts |
| `gate-hinged-double` | two hinged gate leaves, with their posts |
| `gate-sliding` | one sliding gate leaf, with its posts |
| `rolling-shutter` | a shutter that coils above the opening; its plan has no horizontal storage tail |
| `overhead` | a sectional door that rises above the opening; its plan has no swing arc or horizontal storage tail |

![Rolling shutter and overhead door plan symbols](../../img/vertical-door-types.svg)

`fixed`, `projecting` and `curtain-wall` are window-only presentations. Writing one on a door is
OPN09 (error). `panels:` is limited to a curtain-wall window and is OPN10 on a door.
Anything outside the complete style vocabulary is ATT02 (error).

The operation is never inferred from `name:`, width, position or an asset name. An asset may
supply `style:`, but it supplies the same explicit fact as an opening that writes it directly.
The values after the original `hinged`, `sliding` and `auto` set require muro 1.5; writing
one under an older version declaration is VER08.

## Written out

```muro
muro 2.1.0
name Door operations
unit mm

grid X 0 3600 7200
grid Y 0 4500
level L1 0 h:2400 slab:150

asset SD1 door w:800 h:2000 style:sliding name:Single-sliding-door

space /L1/a room X1..X2 Y1..Y2 name:Room-A
space /L1/b room X2..X3 Y1..Y2 name:Room-B
space /out name:Outside outside:1

boundary /L1/a /L1/b t:120 spec:LGS
  door SD1 hinge:N swing:b

boundary /L1/a /out t:150 spec:EW
  door w:900 h:2100 edge:S from-start:750 name:Service-door hinge:W
boundary /L1/b /out t:150 spec:EW
  door w:1200 h:2100 edge:S at:0.4 style:auto name:Main-entrance
```

The three doors are derived at centres (3600, 2250), (1200, 0) and (5040, 0) in that order. The second sits exactly 750 mm plus half its width from the start; the third sits 0.4 along a 3600-long segment that starts at x=3600.

## Attribute tiers

| Attribute | Tier |
|---|---|
| `w` `h` `at` `from-start` `from-end` `edge` `hinge` `swing` | structure — parse lifts these into typed fields |
| `style` `panels` `name` | interpreted — the values are checked |
| `sill` | bottom above the host level in mm in 2.0, carried in earlier versions |
| `spec` `fire` | carried — carried and nothing more |

A key outside the ledger cannot be written unless it carries a namespace containing a dot (`acme.hardware:lever`), or it is ATT03.

`name` is **a name unique inside that boundary**, and it is the key to the opening's identity. Two openings on one boundary with the same name is UID04. A name inherited from an [asset](asset.md) is the name of a type, though, and does not count as a claim of identity — hanging the same leaf twice on one wall does not collide.

## Diagnostics

| Code | Severity | What it says |
|---|---|---|
| OPN01 | error | `hinge` is on the wrong axis |
| [OPN11](../diagnostics/opn.md#opn11) | error | The written or inherited door height raises the head above the storey, including when the sill is omitted |
| OPN02 | error | two openings overlap on one segment |
| OPN03 | warning | a door on an `open` boundary — no effect on passage (it is always passable) |
| OPN04 | error | there is no boundary segment to place the opening on |
| OPN05 | error | there is more than one segment and none is chosen |
| OPN06 | error | the opening is wider than the segment |
| OPN07 | error | an absolute position on the wrong axis, or on a diagonal segment |
| OPN08 | error | part of the opening runs off the segment |
| VRT05 | warning | an opening on a vertical boundary — not interpreted |
| UID04 | error | duplicate `name` within one boundary |

To look a code up by cause and cure, there is [the list of diagnostic codes](../diagnostics/index.md).

## Neighbouring pages

- [boundary](boundary.md) — the relation a door sits on
- [window](window.md) — the opening you do not pass through
- [asset](asset.md) — putting the defaults of a leaf in one place
- [seg](seg.md) — a segmentation along a boundary that cuts no hole
- [koyu check](../cli/check.md)

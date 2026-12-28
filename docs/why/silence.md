---
title: Default boundaries
mode: explanation
---

# Default boundaries

The fragments omit part of the input. See [a complete example](../../examples/two-rooms.muro) for the rooms and the exterior reached by the boundaries.

The [boundary defaults](../reference/muro/defaults.md#boundary) apply to buildings. With [`mode spatial`](../reference/muro/mode.md), an unwritten relation remains unresolved.

## Building boundaries in plan and section {#the-first-two-are-symmetrical}

| Contact | Default relation | Effect of a declaration |
|---|---|---|
| Shared edge on one level | Wall | Specify thickness or openings, or use `type:open` for free passage |
| Overlap on adjacent levels | Floor relation | Describe a stair, shaft or void. A floor solid requires slab thickness |
| Unassigned exterior run | Wall to the unnamed exterior | Identify the adjoining outside space and any openings |

```muro
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
space /out outside:1
boundary /L1/a /out
boundary /L1/b /out
```

```text
✔ Consistent — 3 spaces / 3 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

The two declarations identify the exterior. The third relation is a wall between the two rooms. It has no door.

Invert the default and the reason for this choice becomes visible. If a wall between two touching rooms had to be written, a file would need roughly as many `boundary` lines as it has spaces — 1,364 of them for a 425-space building. That is not description but **dictation**, and it carries not one design decision.

**A declaration is needed only to depart from the default, or to give the defaulted substance a value.**

```muro-part
boundary /L1/a /L1/b type:open          # exception — open, not a wall
boundary /L1/a /L1/b t:120 spec:PW1     # give the defaulted wall a thickness and a spec
boundary /L1/hall /L2/bed type:stair    # exception — a stair, not a floor
```

There used to be a warning for "these touch but no boundary is declared". Once the default became a wall it had no work left to do, and it was retired. **Where silence carries positive meaning, it is not an omission.**

## The outside is not an exception

For each exposed run in this building, koyu derives a wall when the source leaves the outside unspecified. [BND08](../reference/diagnostics/bnd.md#bnd08) identifies the missing reference. Declaring an outside space alone does not assign a boundary to it.

```muro-warn
muro 1.5
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
```

Six lines, and both rooms are enclosed — one wall between them and a wall around the outside of each. What is missing is not substance but a name, and `check` says exactly that:

```text
⚠ …/rooms.muro:line 5: A default wall was derived where /L1/a faces the outside: S 3600mm / N 3600mm / W 4000mm (11200mm over 3 runs) — write a boundary to say which outside it faces
⚠ …/rooms.muro:line 6: A default wall was derived where /L1/b faces the outside: S 3600mm / E 4000mm / N 3600mm (11200mm over 3 runs) — write a boundary to say which outside it faces
✔ Consistent — 2 spaces / 3 boundaries (2 warnings)
```

Declare `/out` and connect each room to it. The warning disappears.

```muro
muro 1.5
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
space /out name:外部 outside:1
boundary /L1/a /out t:150 spec:EW
boundary /L1/b /out t:150 spec:EW
```

**This is the shape the whole page argues for.** Silence gives you the ordinary thing; a declaration departs from it, or gives the defaulted substance a value. The exterior used to be the one place where silence gave you nothing instead, and being the exception is what made it the thing everybody forgot.

**Suppression works by run, not by pair.** Between two spaces, one declaration covers the pair. The outside is not a pair — it is whatever the rest of the perimeter faces — so a boundary written `edge:S` takes the south run and the default keeps the other three. You cannot half-declare your way back into a hole.

## Silence generates derivation — semi-outdoor

The three tiers pay off most clearly in semi-outdoor space. **Semi-outdoor cannot be declared. It is derived.**

```muro
grid X 0 3600 5400
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/room ldk X1..X2 Y1..Y2
space /L1/balcony balcony X2..X3 Y1..Y2
space /out outside:1
boundary /L1/room /L1/balcony t:150
  window w:1600 h:2000
boundary /L1/balcony /out type:open
boundary /L1/room /out
```

The last line is what makes the balcony semi-outdoor. Writing `type:terrace`, or `type:balcony`, does not — **it is the boundary that makes it so.**

```text
L1
  /L1/room	room	ldk	14.40 m2
  /L1/balcony	balcony	balcony	7.20 m2 (semi-outdoor, reported separately)
  Subtotal 14.40 m2
Total 14.40 m2 (indoor floor area)
Semi-outdoor 7.20 m2 (balconies, external stairs and the like — whether they count is a matter of regulatory detail, so it is reported separately)
```

A space with a region that meets the exterior across an `open` or `air:1` boundary is semi-outdoor. A terrace enclosed by a railing is written with `air:1` — there is a thing, but it blocks neither air nor light — and that alone satisfies the condition. **You do not declare the property; you write the composition that produces it.**

## Silence is not licence to be empty

Not having to write something is different from getting a form without it. **If information needed to make a form is missing, `check` errors.**

If no ceiling height can be determined, no wall and no column stands on that level, so this is an error (SUF01). A space that has a region but no determinable level is an error too (SUF02). **koyu does not invent a default and press on** — if a thing cannot be made, it is not made, and the fact is put into words.

The list is in [SUF — sufficiency](../reference/diagnostics/suf.md).

## Next

- [Derived information](source-and-derived.md)
- [What check guarantees](green-is-not-a-building.md)
- [Default boundaries](../reference/muro/defaults.md)
- [Derivation constants](../reference/form/constants.md) — what is derived when nothing is written

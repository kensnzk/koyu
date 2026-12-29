---
title: Find spaces you cannot reach
mode: howto
---

# Find spaces you cannot reach

See [a complete example](../../examples/steps/06-finished.muro) for the levels and the rooms on either side of each boundary.

Run [`validate`](../reference/cli/validate.md) to find spaces with no route outside. Use [`doors`](../reference/cli/doors.md) to test a particular route. A sealed building can pass `check`.

## Why buildings seal themselves

In building mode, touching spaces on the same level default to a [wall without a door](../reference/muro/defaults.md).

## 1. Sweep the whole model — validate

Save this example as `house.muro`. The [schematic access rule](../reference/validate/access.md#access-unreachable) tests paths to any `outside:1` space. It checks spaces with a region, excluding outside spaces, voids and spaces typed `shaft`.

```muro
muro 1.5
name A sealed house
unit mm

grid X 0 3600 5400
grid Y 0 4000
level L1 0 h:2400 slab:500
level L2 2900 h:2400 slab:500
level R 5800 slab:500

space /out name:Outside outside:1

space /L1/ldk  ldk     X1..X2 Y1..Y2 name:LDK
space /L1/hall hall    X2..X3 Y1..Y2 name:Entry
space /L2/bed  bedroom X1..X2 Y1..Y2 name:Bedroom
space /L2/hall hall    X2..X3 Y1..Y2 name:Upper-hall

boundary /L1/hall /out edge:E t:150 spec:EW
  door w:900 name:Front-door
boundary /L1/ldk /out edge:W t:150 spec:EW
boundary /L2/bed /out edge:W t:150 spec:EW
boundary /L2/hall /out edge:E t:150 spec:EW

boundary /L1/hall /L2/hall type:stair
boundary /L1/ldk /out edge:S
boundary /L1/ldk /out edge:N
boundary /L1/hall /out edge:S
boundary /L1/hall /out edge:N
boundary /L2/bed /out edge:S
boundary /L2/bed /out edge:N
boundary /L2/hall /out edge:S
boundary /L2/hall /out edge:N
```

```text
$ npx tsx src/cli.ts check house.muro
✔ Consistent — 5 spaces / 15 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

The file declares twelve exterior boundaries and one stair connection. Two default walls bring the total to fifteen. The front door connects the hall to the outside. Neither room connects to a hall.

```text
$ npx tsx src/cli.ts validate house.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03
✖ [koyu.schematic.access.unreachable] house.muro:line 13: Cannot reach the exterior: /L1/ldk (no passable boundary leads out — write a door)
✖ [koyu.schematic.access.unreachable] house.muro:line 15: Cannot reach the exterior: /L2/bed (no passable boundary leads out — write a door)
Validation — 2 violations / 0 cautions
  koyu.profile.schematic-screen@1 — 3 evaluated / 14 not applicable / 0 indeterminate / 0 error
```

Both rooms trigger `koyu.schematic.access.unreachable`. [Exit code 1](../reference/cli/validate.md#exit-codes) also covers an inconsistent model or an incomplete assessment. Use `--json` to distinguish the causes.

## 2. Count one route — doors

To count between a specific pair, use `doors`. It prints the fewest doors and the route.

```text
$ npx tsx src/cli.ts doors house.muro /L2/bed /out
Cannot reach /out from /L2/bed
```

The bedroom has no route to `/out`. The command exits 1.

## 3. See which edges are walls — graph

[`koyu graph`](../reference/cli/graph.md) lists each space's neighbours with the kind of boundary between them.

```text
$ npx tsx src/cli.ts graph house.muro
/out (Outside)
  — 1 door → /L1/hall  (spec:EW)
  | wall → /L1/ldk  (spec:EW)
  | wall → /L2/bed  (spec:EW)
  | wall → /L2/hall  (spec:EW)
  | wall → /L1/ldk
  | wall → /L1/ldk
  | wall → /L1/hall
  | wall → /L1/hall
  | wall → /L2/bed
  | wall → /L2/bed
  | wall → /L2/hall
  | wall → /L2/hall
/L1/ldk (LDK)
  | wall → /out  (spec:EW)
  | wall → /out
  | wall → /out
  | wall → /L1/hall
/L1/hall (Entry)
  — 1 door → /out  (spec:EW)
  ↕ stair → /L2/hall
  | wall → /out
  | wall → /out
  | wall → /L1/ldk
/L2/bed (Bedroom)
  | wall → /out  (spec:EW)
  | wall → /out
  | wall → /out
  | wall → /L2/hall
/L2/hall (Upper-hall)
  | wall → /out  (spec:EW)
  ↕ stair → /L1/hall
  | wall → /out
  | wall → /out
  | wall → /L2/bed
```

`| wall` marks an impassable wall. Compare the graph with the declarations. The two room-to-hall pairs have no declared boundary. The north and south exterior walls are explicit even though their graph entries also omit `spec:`.

## 4. Write a door on the boundary that blocks

Append both boundaries to `house.muro`. Each declaration replaces the default wall and gives it a door.

```muro-part
boundary /L1/ldk /L1/hall t:120 spec:LGS
  door w:800
boundary /L2/bed /L2/hall t:120 spec:LGS
  door w:800
```

```text
$ npx tsx src/cli.ts doors house.muro /L2/bed /out
2 doors — /L2/bed → /L2/hall → /L1/hall → /out

$ npx tsx src/cli.ts validate house.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03
✔ Nothing caught by validation (this is a judgement, not a guarantee about the composition)
  koyu.profile.schematic-screen@1 — 3 evaluated / 14 not applicable / 0 indeterminate / 0 error
```

The route now crosses the bedroom door and the front door. The stair connects the halls without adding a door. The assessment completes with no findings.

## Which boundaries are edges

`doors` and the exterior reachability rule both use the boundary kind and the presence of a door.

| Boundary | Passable | Doors counted |
|---|---|---|
| `wall` (default, no door) | no | — |
| `wall` with a `door` | yes | 1 |
| `open` | always | 0 |
| `stair` (vertical) | always | 0 |
| `shaft` (vertical) | no | — |
| `void` (vertical) | no | — |

**`air:1` is about enclosure, not about passage.** Balustrades, railings and boundary walls let air through and people not. Write a door if people should pass.

```text
$ npx tsx src/cli.ts doors examples/house.muro /home/void /home/hall2
Cannot reach /home/hall2 from /home/void
```

A shaft is continuous and still not a route.

```text
$ npx tsx src/cli.ts doors examples/tower/main.muro /L1/ev /L2/ev
Cannot reach /L2/ev from /L1/ev
```

## Three reasons for "cannot reach"

1. **A doorless wall on the route** — including a default wall. By far the most common.
2. **The only link between levels is a `shaft` or `void` boundary.** Neither permits passage. A space of the same name or type does not by itself block every route. See [passability](../reference/validate/access.md#what-counts-as-passable).
3. **The start or the end path does not exist.** A misspelling produces the same message, so check the paths with `graph` first.

## Doors that open where there is no floor

The [void-only rule](../reference/validate/access.md#access-voidonly) flags rooms whose passable neighbours are all voids. It checks the neighbours separately from the route to the exterior.

```text
✖ [koyu.schematic.access.unreachable] voidonly.muro:line 14: Cannot reach the exterior: /L2/bed (no passable boundary leads out — write a door)
✖ [koyu.schematic.access.voidonly] voidonly.muro:line 14: Doors open only onto a void: /L2/bed (they open where there is no floor, so nobody can pass)
```

The same thing happens outdoors. **Give a balcony only a `window` and nobody can step onto it.** An opening is either passage (`door`) or daylight (`window`); one opening cannot claim both. A full-height sliding assembly is written as a `door` for the sliding leaves and a `window` for the fixed panes.

## Cars that cannot get out

Car parks have their own test, separate from the pedestrian one. `koyu.schematic.access.parking` is a violation when a car park has **no opening at least 2400mm wide, no `type:open` boundary and no ramp**. A basement car park served only by a person-sized door is caught here.

```text
✖ [koyu.schematic.access.parking] main.muro:line 32: No vehicle route to the exterior: /B2/park (needs an opening at least 2400mm wide, a type:open boundary, or a ramp)
✖ [koyu.schematic.access.parking] main.muro:line 32: No vehicle route to the exterior: /B1/park (needs an opening at least 2400mm wide, a type:open boundary, or a ramp)
✖ [koyu.schematic.access.parking] main.muro:line 33: No vehicle route to the exterior: /B2/ramp (needs an opening at least 2400mm wide, a type:open boundary, or a ramp)
```

<a id="next"></a>

**Related** · [Connect storeys](connect-storeys.md) · [Subdivide a dwelling into rooms](subdivide-a-unit.md) · [Add a storey](add-a-storey.md)

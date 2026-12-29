---
title: Find spaces you cannot reach
mode: howto
---

# Find spaces you cannot reach

In building mode, adjoining rooms can pass `check` with a [closed wall](../reference/muro/defaults.md) between them. Use [`validate`](../reference/cli/validate.md) to find rooms with no route outside and [`doors`](../reference/cli/doors.md) for one route. See [a complete example](../../examples/steps/06-finished.muro).

## 1. Find unreachable rooms {#validate}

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

## 2. Test a route {#doors}

To count between a specific pair, use `doors`. It prints the fewest doors and the route.

```text
$ npx tsx src/cli.ts doors house.muro /L2/bed /out
Cannot reach /out from /L2/bed
```

The bedroom has no route to `/out`. The command exits 1.

## 3. Identify walls {#graph}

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

## 4. Add doors {#edit}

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

## Missing paths and impassable boundaries {#passage}

Check both paths with `graph` first. An unknown path gives the same message as a blocked route. For [pedestrian access](../reference/validate/access.md#what-counts-as-passable), a door costs one, an `open` boundary or stair costs zero, and a wall without a door blocks passage. A railing with `air:1` still needs a door.

```text
$ npx tsx src/cli.ts doors examples/house.muro /home/void /home/hall2
Cannot reach /home/hall2 from /home/void
```

A `shaft` or `void` boundary also blocks passage. A space with the corresponding name or type does not by itself block every route.

```text
$ npx tsx src/cli.ts doors examples/tower/main.muro /L1/ev /L2/ev
Cannot reach /L2/ev from /L1/ev
```

## Doors that open where there is no floor

The [void-only rule](../reference/validate/access.md#access-voidonly) checks whether every passable neighbour is a void, independently of the exterior route.

```text
✖ [koyu.schematic.access.unreachable] voidonly.muro:line 14: Cannot reach the exterior: /L2/bed (no passable boundary leads out — write a door)
✖ [koyu.schematic.access.voidonly] voidonly.muro:line 14: Doors open only onto a void: /L2/bed (they open where there is no floor, so nobody can pass)
```

A balcony window provides no passage. For full-height sliding glazing, write the sliding leaves as a `door` and the fixed panes as a `window`.

## Vehicle access {#parking}

The [parking rule](../reference/validate/access.md#access-parking) checks vehicle access separately. A pedestrian door alone fails. Look for a passage at least 2400 mm wide, an `open` boundary or a ramp.

```text
✖ [koyu.schematic.access.parking] main.muro:line 32: No vehicle route to the exterior: /B2/park (needs an opening at least 2400mm wide, a type:open boundary, or a ramp)
✖ [koyu.schematic.access.parking] main.muro:line 32: No vehicle route to the exterior: /B1/park (needs an opening at least 2400mm wide, a type:open boundary, or a ramp)
✖ [koyu.schematic.access.parking] main.muro:line 33: No vehicle route to the exterior: /B2/ramp (needs an opening at least 2400mm wide, a type:open boundary, or a ramp)
```

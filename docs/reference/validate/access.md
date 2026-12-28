---
title: Reachability — access.*
mode: reference
---

# Reachability — access.*

| rule | level |
|---|---|
| [`koyu.schematic.access.unreachable`](#access-unreachable) | violation |
| [`koyu.schematic.access.voidonly`](#access-voidonly) | violation |
| [`koyu.schematic.access.throughtenant`](#access-throughtenant) | caution |
| [`koyu.schematic.access.parking`](#access-parking) | violation |
| [`koyu.schematic.access.backofhouse`](#access-backofhouse) | caution |

In building mode, a room enclosed by walls can pass `check` without a way out. The
[schematic profile](index.md) checks access separately. In [spatial mode](../muro/mode.md)
these rules are indeterminate.

## What counts as passable

**Passable by a person** — a `type:open` boundary, a `type:stair` boundary joining levels, and a wall with a `door` written on it. `type:shaft` and `type:void` are not passable. Windows are not passable.

**Intermediate spaces** — the checks for tenant crossings, parking and back-of-house
access exclude spaces declaring `void:1` and spaces typed `shaft` from the middle of a
route. Exterior reachability allows both. The [void-only rule](#access-voidonly)
checks immediate neighbours.

> **Note that the spelling is guarded on one side only.** `void:1` is a key in the [ledger](../muro/attributes.md), so `voi:1` stops at [ATT03](../diagnostics/att.md#att03). `shaft` is **a free word in the type position**, so `shaftt` makes this rule quietly stop applying. Core reads no type at all; the judging face does — and that face [does not freeze](../scope.md).

**Passable by a car** (used only by [`koyu.schematic.access.parking`](#access-parking)) — a `type:open` boundary, a `door` at least 2400mm wide, and the vertical link of a space carrying `ramp:`. **The vertical link of a stair is, to a car, merely a step.**

## `koyu.schematic.access.unreachable` — the outside cannot be reached {#access-unreachable}

`violation`

A space with a region cannot reach an `outside:1` space along passable boundaries.

```muro-fail
muro 1.5
grid X 0 4000
grid Y 0 5000
level L1 0 h:2700 slab:150
space /out outside:1
space /L1/a room X1..X2 Y1..Y2
boundary /L1/a /out t:150
```

```text
✖ [koyu.schematic.access.unreachable] main.muro:line 6: Cannot reach the exterior: /L1/a (no passable boundary leads out — write a door)
Validation — 1 violation / 0 cautions
```

The wall to the outside was written. There is no opening in it. **What is asked is reachability, not the presence of a door** — a door into a dead end still leads nowhere.

The rule skips starting spaces with no region, exterior spaces, spaces typed
`shaft` and spaces declaring `void:1`. A route can still cross a void or shaft
through passable boundaries. With no exterior space the rule is `not-applicable`.

**Fix** — write a `door` somewhere along the route out. A boundary to the outside has several segments, so pick one with `edge:N/E/S/W`.

```muro
muro 1.5
grid X 0 4000
grid Y 0 5000
level L1 0 h:2700 slab:150
space /out outside:1
space /L1/a room X1..X2 Y1..Y2
boundary /L1/a /out t:150
  door w:900 edge:S
```

To find where the chain breaks, [`koyu doors`](../cli/doors.md) answers with the route of fewest doors.

## `koyu.schematic.access.voidonly` — the doors open only onto a void {#access-voidonly}

`violation`

The space has passable boundaries, and every one of them leads to a space declaring `void:1`.

```muro-fail
muro 1.5
grid X 0 4000 8000
grid Y 0 5000
level L1 0 h:2700 slab:150
space /L1/v X1..X2 Y1..Y2 void:1
space /L1/a room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /L1/v type:open
boundary /L1/v /out type:open
boundary /L1/a /out
```

```text
✖ [koyu.schematic.access.voidonly] main.muro:line 6: Doors open only onto a void: /L1/a (they open where there is no floor, so nobody can pass)
Validation — 1 violation / 0 cautions
```

The graph connects `/L1/a` to `/out` through `/L1/v`, so exterior reachability
passes. The only passable neighbour of `/L1/a` has no floor, so `voidonly` fails.

This rule does not care whether an exterior exists. It also does not fire on a space with no passable boundary at all — that is [`koyu.schematic.access.unreachable`](#access-unreachable)'s job.

**Fix** — write a door to a neighbour that has a floor (a corridor, a stair). If the edge onto the void really is open, it is a place to **look down from**, not to walk through: make it an `air:1` wall (a railing) rather than `type:open`.

```muro
muro 1.5
grid X 0 4000 8000
grid Y 0 5000
level L1 0 h:2700 slab:150
space /L1/v X1..X2 Y1..Y2 void:1
space /L1/a room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /L1/v air:1 h:1100
boundary /L1/v /out type:open
boundary /L1/a /out
  door w:900 edge:S
```

## `koyu.schematic.access.throughtenant` — the escape runs through a tenancy {#access-throughtenant}

`caution`

Every route out of a space whose type is `stair` passes through a `lease.category:rentable` space.

```muro-caution
muro 1.5
grid X 0 3000 9000
grid Y 0 6000
level L1 0 h:2700 slab:150
space /out outside:1
space /L1/s stair X1..X2 Y1..Y2
space /L1/t room X2..X3 Y1..Y2 lease.category:rentable
boundary /L1/s /L1/t
  door w:900
boundary /L1/t /out
  door w:1800 edge:S
boundary /L1/s /out t:150
```

```text
⚠ [koyu.schematic.access.throughtenant] main.muro:line 6: Escape from /L1/s passes through rentable space (if the tenant locks up, there is no way out)
Validation — 0 violations / 1 caution
```

**The moment the tenant locks up, that stair stops being an escape.** `lease.category:` resolves through the zones above a space, so the judgement applies even when the individual units do not carry it, as long as a parent zone says `lease.category:rentable`.

**Why this is a caution** — whether it may pass through is a fact on the side of the lease and the jurisdiction, and it is not in what was written. Designs that run a dedicated passage through a tenancy do exist. It is worth doubting, but there is nothing here on which to rule.

**Fix** — write a route out that avoids the tenancy (a common corridor, a lobby). If the stair discharges directly, write a `door` on that boundary.

## `koyu.schematic.access.parking` — a car cannot get out {#access-parking}

`violation`

A space typed `parking` or `ramp` cannot reach the outside along car-passable boundaries.

**The population is the type position, not a key.** Where cars belong is the room's purpose, and that is what the type says; a key would be a second place to write the same fact.

```muro-fail
muro 1.5
grid X 0 6000
grid Y 0 6000
level L1 0 h:2700 slab:150
space /out outside:1
space /L1/p parking X1..X2 Y1..Y2
boundary /L1/p /out
  door w:900 edge:S
```

```text
✖ [koyu.schematic.access.parking] main.muro:line 6: No vehicle route to the exterior: /L1/p (needs an opening at least 2400mm wide, a type:open boundary, or a ramp)
Validation — 1 violation / 0 cautions
```

**People get out through a 900mm door and a stair, so [`koyu.schematic.access.unreachable`](#access-unreachable) never sees this.** That is why parking is asked with a different traveller.

**Fix** — make the vehicle opening `door w:2400` or wider, or make the boundary `type:open`. For parking above or below grade, write `ramp:` on the ramp space and join the levels with `stack` — that vertical link is the only way a car changes level.

```muro
muro 1.5
grid X 0 6000
grid Y 0 6000
level L1 0 h:2700 slab:150
space /out outside:1
space /L1/p parking X1..X2 Y1..Y2
boundary /L1/p /out
  door w:2400 edge:S
```

## `koyu.schematic.access.backofhouse` — unreachable from a common corridor without crossing the back of house {#access-backofhouse}

`caution`

A `lease.category:common` space declaring a vertical run (`stair:` / `escalator:`) cannot be reached from a common corridor without crossing a space whose type is `backyard`.

```muro-caution
muro 1.5
grid X 0 3000 6000 9000
grid Y 0 8000
level L1 0 h:2700 slab:300
level L2 3000 h:2700 slab:300
space /L1/c corridor X1..X2 Y1..Y2 lease.category:common
space /L1/b backyard X2..X3 Y1..Y2
space /L1/e room X3..X4 Y1..Y2 lease.category:common escalator:N
space /L2/e room X3..X4 Y1..Y2 lease.category:common
space /out outside:1
stack e L1..L2 type:stair
boundary /L1/c /L1/b
  door w:900
boundary /L1/b /L1/e
  door w:900
boundary /L1/c /out
  door w:900 edge:S
boundary /L1/b /out
boundary /L1/e /out
boundary /L2/e /out
```

```text
⚠ [koyu.schematic.access.backofhouse] main.muro:line 8: /L1/e cannot be reached from a common corridor without passing through back-of-house (visitors cannot use this vertical circulation)
Validation — 0 violations / 1 caution
```

A common vertical run belongs to the customer's route. If reaching its foot means crossing the back of house, no customer rides it.

**Entry to the space itself must be horizontal.** Allow its own vertical link and the circle "come down that escalator from the floor above and you arrive at its foot" closes, letting a stranded run pass unnoticed. So the check only considers routes that do not use a `type:stair` boundary incident to the space in question.

**A building with no common corridor (type `corridor` and `lease.category:common`) is never asked.** A house draws no customer/staff distinction, and its stair should not be reported as stranded.

**Why this is a caution** — "every common vertical run is for customers" is a coarse inference. A common stair meant for staff can be misread as a customer's.

**Fix** — move it where the common corridor reaches it directly, or write a door between it and the corridor. If it really is for staff, drop `lease.category:common`.

```muro
muro 1.5
grid X 0 3000 6000 9000
grid Y 0 8000
level L1 0 h:2700 slab:300
level L2 3000 h:2700 slab:300
space /L1/b backyard X1..X2 Y1..Y2
space /L1/c corridor X2..X3 Y1..Y2 lease.category:common
space /L1/e room X3..X4 Y1..Y2 lease.category:common escalator:N
space /L2/e room X3..X4 Y1..Y2 lease.category:common
space /out outside:1
stack e L1..L2 type:stair
boundary /L1/b /L1/c
  door w:900
boundary /L1/c /L1/e
  door w:900
boundary /L1/b /out
boundary /L1/c /out
  door w:900 edge:S
boundary /L1/e /out
boundary /L2/e /out
```

## See also

- [`koyu doors`](../cli/doors.md) — the route between two spaces that passes fewest doors
- [Columns](column.md) — the other reason a door does not work: something stands in it
- [The validation ledger](index.md) — every rule, and why a judgement is not a diagnostic

---
title: The arithmetic of vertical runs
mode: reference
---

# The arithmetic of vertical runs

The fragments omit part of the input. See [a complete example](../../../examples/basement/main.muro) for the level heights and the spaces linked by each run.

For a directional stair, koyu derives the count and going from the region, finished rise and direction. A [named route](../muro/vertical-circulation.md#named-flights-and-landings) supplies a centre line, width and riser count for each flight.

```muro-part
space /B2..B1/st stair X3..X3+2600 Y2..Y2+5400 name:避難階段 stair:N form:return
```

```sh
npx tsx src/cli.ts runs examples/basement/main.muro
```

```text
B2→B1	lift	EV	/B2/ev
B2→B1	ramp	車路	rise 3700mm	return	slope 1/7.2	going 26800mm	/B2/ramp
B2→B1	stair	避難階段	rise 3700mm	return	21 risers of 176mm, tread 300mm	going 6000mm	/B2/st
B1→L1	lift	EV	/B1/ev
B1→L1	ramp	車路	rise 3700mm	return	slope 1/7.2	going 26800mm	/B1/ramp
B1→L1	stair	避難階段	rise 3700mm	return	21 risers of 176mm, tread 300mm	going 6000mm	/B1/st
L1→R	lift	EV	/L1/ev
```

The 21, the 176mm, the 300mm and the 6000mm appear nowhere in the source. Here is the arithmetic that produces them.

## Local coordinates

A directional run is measured in **t** (from 0 in the direction of travel) and **s** (from the left of the direction of travel). The direction of rise, such as `stair:N`, fixes t, and s follows from it.

`turn:` is L **only when `L` is written**; unwritten and invalid values are both R.

## When no shape is generated at all

Any of these produces no shape whatsoever. [RUN01–05 / SUF04](../diagnostics/run.md) put it into words.

- Zero or two or more vertical-circulation declarations
- The [rectangular frame](../muro/vertical-circulation.md#a-room-beneath-a-return-stair) cannot be determined
- The level cannot be determined
- A stair without a direction or `path`, a ramp or escalator without a direction, or a lift with a value other than `1`
- `form:` other than `straight` or `return`
- `form:return` on something other than a stair or a ramp
- No level above (lifts excepted)
- The entry landing consumes the full length
- A turning run leaves no run length

**A lift has a shape even with no level above** — the car closes on its own level.

## Entry landing and step division

For `stair:path`, the first and last points of each flight locate its first and last risers. The distance along the centre line divided by `risers − 1` gives the going. The [flight stations](#stair-construction) follow this line.

For a directional run, an entry band remains at the near end. A straight run keeps one at the far end too.

**The entry band is floor, not landing.** Starting a run at the edge means the stair-hall door hits a tread directly. Its depth is `entry:`, or `ENTRY_LANDING` (1100mm).

```text
usable = length − entry            (form:return)
usable = length − entry × 2        (form:straight)

risers = max(2, ⌈rise ÷ (riser: ?? 180)⌉)
riser  = rise ÷ risers
going  = usable ÷ max(1, risers − 1)
slope  = rise ÷ run length
```

`riser:` is **an upper bound on the riser**, not the riser itself. The value written decides the riser count; the actual riser is the finished rise divided by that count.

## Turning

For `form:return`, the width is halved unless the stair specifies `flights:` ranges. An intermediate landing sits at the far end. With `turn:R` the first flight runs on the left of the direction of travel, with `turn:L` on the right. The return ends at the departure station unless `arrival-at` sets an independent end.

The split of the steps is:

```text
k             = min(risers − 1, max(1, round(risers ÷ 2)))
landing level = departure finish + k × riser
```

**`round` rounds a half up, so with an odd riser count the lower flight has one step more.** The second flight is also geometrically reversed — the low-t side is the high one. A turning ramp puts its landing at exactly half the rise.

### The landing is the remainder

Run length, going and landing are tied by a single equation, and at most two of them can be written. What a designer wants to hold is the comfort of the going, so **by default the remainder goes to the landing**.

```text
landing: written : max(LANDING_MIN, the written value)
ramp             : max(LANDING_MIN, min(width ÷ 2, (length − entry) ÷ 3))
stair            : max(LANDING_MIN, min((length − entry) − n × target going,
                                        (length − entry) − LANDING_MIN))
```

For the stair, n is `max(1, max(k − 1, risers − k − 1))` and the target going is `tread:`, or `TREAD_TARGET` (300mm). Write `landing:` and the going becomes the remainder instead. Derived or written, a landing below `LANDING_MIN` (1100mm) is raised to the minimum.

### Solve it

`/B2/st` is a 2600 × 5400 rectangle. `stair:N`, so the length is 5400 and the width 2600, over a storey rise of 3700.

```text
entry       = 1100                             (default)
risers      = max(2, ⌈3700 ÷ 180⌉) = 21
riser       = 3700 ÷ 21 = 176.19mm             → "21 risers of 176mm"
k           = min(20, round(21 ÷ 2)) = 11
n           = max(1, max(11−1, 21−11−1)) = 10
landing     = max(1100, min(4300 − 10×300, 4300 − 1100)) = 1300
run length  = 5400 − 1100 − 1300 = 3000
going, 1st  = 3000 ÷ (11 − 1) = 300mm
going, 2nd  = 3000 ÷ (10 − 1) = 333.3mm
```

The aggregate going is **the tightest flight**, so 300mm, and the total run length is 3000 × 2 = **6000mm**. That is the CLI line, exactly.

## Side by side — escalators

The nominal width of one unit is `lane:`, or `LANE_ESCALATOR` (1200mm).

```text
units      = max(1, ⌊width ÷ nominal⌋)
unit width = min(nominal, width ÷ units)
remainder  = (width − unit width × units) ÷ 2  split evenly between the two edges
```

**Units alternate in direction of travel** — next to an up escalator is one coming down. `lane:` has no effect on stairs, ramps or lifts (the count is always one).

`/L1/es` in `examples/complex/` is 3200 wide, so:

```text
unit 1 : t 1100…10900, s 400…1600,  up
unit 2 : t 1100…10900, s 1600…2800, down (same geometry, opposite direction of travel)
```

`⌊3200 ÷ 1200⌋ = 2` units at 1200mm each, remainder 800 split 400 to each edge.

## Aggregate values

| Value | What it counts |
|---|---|
| `going` (total horizontal run) | **the first unit only.** Both flights of a turning run count |
| `tread` | **the tightest flight** represents it |
| `slope` | **the steepest flight** represents it |

Either flight can have the smaller going. A `path` run reports the largest riser, smallest going and smallest flight width. These extrema can belong to different flights. Read each part for its own dimensions.

## Solids

| Part | Shape |
|---|---|
| Landing | a slab; top at the landing level, thickness `SLAB_T` (200mm) |
| Stair flight | for k risers there are **k − 1 tread boards** (the top step is carried by the floor above). The top of tread i is bottom + i × riser, thickness riser + `TREAD_SOLID` (200mm) |
| Ramp, escalator | one inclined slab, thickness `SLAB_T` |
| Escalator balustrade | two per unit; width `min(140, unit width ÷ 8)`, thickness 100mm, raised 900mm above the tread surface |
| Lift car | a box inset `min(300, shorter side ÷ 6)` on all four sides — the inset is **one value shared by all four**, not solved per side. **Constant height regardless of storey pitch**, from FL + 60 to FL + 2400 |

**The tilt is decided by the z values, never by the direction of travel.** A down escalator tilts geometrically the same way an up one does; only the direction people move differs. Reading that one word geometrically as well is what once tilted the down unit into a mirror image, drew its arrow pointing up, and made the second unit vanish from the plan.

## Stair construction

On a `path` run, `parts` retains the uphill sequence. Each flight's
`stations` pair a centre-line distance with the actual left and right
points. They include intermediate samples on a curve. Only integer
multiples of the going are nosings. `cells` divides the outline into
convex pieces for slab trimming, sections and solids.

A `construction` row can add a sloping underside, handrails, posts and
side components. With `waist` the underside rises between successive
stations. Use `formBodies` to read the footprint and both heights at
every vertex. A bounding rectangle or the extreme heights alone lose
the slope. The rail is 40 × 40 mm, centred 60 mm from the edge. The
posts are 30 × 30 mm. They occupy the first and last tread centres
and each whole number of goings within the requested pitch, at least
one going apart. Intermediate landing rails follow the free perimeter.
A curb or sidewall occupies a 40 mm strip on the selected flight edges.

For an explicit `clearance`, koyu intersects each tread and intermediate
landing with the footprints of beams, slabs, roofs and other stair runs.
It compares the underside at the overlap with the walking surface. A
shortfall reports the run, part, station and obstruction. This checks
the declared vertical dimension. It does not check door swings, a
person's full path, furnishings or a regulatory minimum.

## Arrival floor and edge

In muro 2.0.0 a vertical `type:stair` boundary links the departure
space to a receiving room on the next level. A stair, ramp or escalator
cuts the footprint of its flights and landings from the connected floor,
on ordinary and fitted storeys alike. Only the intersection with the
room is removed. An escalator cuts the lanes and leaves the side
margins. The room allocation stays intact. A run without that boundary
uses the next level elevation and cuts no upper floor.

The rise is the receiving finish minus the departure finish. Take the
floor just before the first flight and just beyond the last, across
each full end edge. Use the actual edge width, including a taper or a
pair of transverse grid spans. A profile contributes its elevation
at that edge. An area ending inside the opening contributes nothing
at the exit. The finish must be level across each edge and the rise
must be positive. A return stair uses this rise to locate its automatic
landing before testing `arrival-at`. On an intermediate storey the
incoming and outgoing flights can meet separate floor areas.

A directional return stair with a positive entry has a guard along the
arrival edge above the first flight. The interval shared with the next
take-off remains open. The guard belongs to the arrival level in plan
and scene, with the run below as its reference. Its base follows the
finish directly under the guard, even where the last riser meets a
different area. A named route normally has no automatic arrival guard.

For a [variable width](../muro/vertical-circulation.md#variable-width-and-spiral-stairs)
the run reports the minimum width. The part carries the written `widths`.
Use the left and right points in `stations` for the local dimensions and
`cells` for the surface pieces. A single outline can cross itself.

For a closed flight or one passing above itself, `openFrom` names the
first tread whose top would leave less than the requested clearance to
the arrival slab. A raised finish keeps the slab underside in place.
A lowered area takes the underside down over its own footprint.
Only cells from that tread onward cut the floor. The
opening must leave both a covered lower portion and a clear exit edge.
The clearance check also compares overlapping turns of the same stair.
With `rail`, a 70 mm wide guard rises 1100 mm on the receiving floor
along both rims and the low end of this opening. The exit stays open.
A guard that folds or closes the inner radius is invalid.

## Neighbouring pages

- [The plan](plan.md) — how ascending and descending runs complement each other on one sheet
- [Constants and tolerances](constants.md) — where 180 / 300 / 1100 / 1200 / 200 / 400 come from
- [vertical-circulation](../muro/vertical-circulation.md) — how to write a run
- [RUN diagnostics](../diagnostics/run.md) — when no shape is generated
- [runs judgements](../validate/runs.md) — is it climbable, is the slope within bounds
- [koyu runs](../cli/runs.md) — see the arithmetic as a table

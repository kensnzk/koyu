---
title: stack — carrying a vertical boundary across storeys
mode: reference
---

# stack — carrying a vertical boundary across storeys

See [a complete example](../../../examples/mansion.muro) for the levels, parent zones and repeated rooms.

A space that runs vertically through a building — a stair enclosure, a lift shaft, a void — otherwise forces the same relation to be written once per storey. `stack` **writes it once and carries it across every storey**.

```text
stack <name> <level range> type:stair|shaft|void [attributes...]
```

`<name>` is the path after the level, without a leading `/`. For example, `stack A/st L1..L2 type:stair` connects `/L1/A/st` to `/L2/A/st`. The level range takes the form `L1..L11`, and `type:` is required.

```muro-part
stack st1 L1..L11 type:stair
stack st2 L1..L11 type:stair
stack ev  L1..L11 type:shaft
```

This says "draw one vertical boundary for every consecutive pair of levels". `stack ev L1..L3 type:shaft` is the same as these two lines.

```muro-part
boundary /L1/ev /L2/ev type:shaft
boundary /L2/ev /L3/ev type:shaft
```

## The type says topology and nothing else

Without a vertical boundary, stacked spaces have no direct connection in the graph. `stack` declares one of the following relations on each consecutive pair.

| Type | Meaning |
|---|---|
| `stair` | Passable. Stairs, ramps and escalators all sit here |
| `shaft` | Continuous but not passable (a lift shaft, a duct) |
| `void` | Not passable. The upper space should declare `void:1` ([VRT04](../diagnostics/vrt.md#vrt04)) |

The [space and level](level.md#when-a-floor-is-generated) determine whether a floor exists. A vertical boundary alone cuts no opening. For a double-height void, `void:1` on the upper space omits its floor. For a stair, ramp or escalator, connect the [run](vertical-circulation.md) to the room above with `type:stair` to cut the [arrival floor](../form/vertical-runs.md#arrival-floor-and-edge).

```text
✖ c.muro:line 13: A stack type is stair / shaft / void: undefined
✖ b.muro:line 11: A stack type is stair / shaft / void: floor
```

## Attributes are handed to every pair

Every `key:value` other than `type:` rides on all of the generated boundaries with the same value.

```muro-part
stack a L1..L3 type:stair spec:RC name:Main-stair
```

```json
{
  "between": ["/L1/a", "/L2/a"],
  "a": "/L1/a",
  "kind": "stair",
  "attrs": { "name": "Main-stair", "spec": "RC" }
}
```

A boundary's `name:` and `stack`'s first argument are different things: the first is the boundary's display name, the second is a segment of a space path.

## The spaces have to be there

`stack` makes boundaries, not spaces. If any level in the range lacks a `/Lk/<name>` space, `check` stops on the undefined space.

```text
✖ b.muro:line 11: References an undefined space: /L3/st
```

The spaces themselves fit on one line through [span expansion](#span-expansion), so the pair reads like this.

```muro-part
space /L1..L3/st stair X1..X2 Y1..Y2 name:stair lease.category:common stair:N form:return
stack st L1..L3 type:stair
```

## stack does not survive

`stack` is expanded into ordinary `boundary` declarations while the file is parsed. **Neither the model nor the canonical JSON contains `stack`.** The one-line version and the hand-written pairs yield the same canonical JSON.

---

## Span expansion

The same level-range spelling `stack` uses also works as the **first segment** of a path on `space`, `zone` and `boundary`.

```muro-part
space /L2..L9/B unit X2..X3 Y1..Y2 name:"type B" lease.category:exclusive
zone /L3..L10/A name:"type A" lease.category:exclusive
boundary /L2..L9/A/ldk /L2..L9/A/hall t:100 spec:LGS
  door w:800 name:D
```

It exists so a typical floor is written once. **Only the first segment expands**; a `..` written further along the path stays literal.

### The order is by z, not by numbering

`L1..L2` expands to "every declared level whose z lies between the two ends, inclusive, in ascending z order". **Whether the names form a sequence is not consulted.**

```muro-part
level L1 0  h:2000 slab:200
level M1 2200 h:2000 slab:200
level L2 4400 h:2700 slab:300
space /L1..L2/a room X1..X2 Y1..Y2 name:room
```

That one line becomes **three** spaces: `/L1/a`, `/M1/a`, `/L2/a`. To leave the mezzanine out, split the range into two lines.

### How a range may be spelled

Each endpoint of a path span or `stack` range must be letters followed by digits. A level named `R` or `PH` can fall between the endpoints. [Explicit column runs](column.md#explicit-continuous-centre) also accept such names as endpoints.

```text
✖ b.muro:line 11: Cannot read the level range: L1..R
```

Both ends must already be declared, and a backwards range is refused.

```text
✖ b.muro:line 11: The range includes an undeclared level (declare level first): L1..L9
✖ b.muro:line 11: The range runs backwards: L2..L1
```

### One line, one range

If both paths on a `boundary` line use spans, the spans must match. A fixed path stays unchanged. For example, `boundary /L2..L9/A /out` connects each expanded space to the same exterior.

```text
✖ b.muro:line 12: Level ranges on one line must agree: L1..L3, L1..L2
```

### Indented lines ride on every expansion

A `door`, `window`, `seg` or `area` indented under an expanded line attaches to **every expansion**. Write the door once and it rides on every storey.

```muro-part
boundary /L1..L3/a /L1..L3/b t:100 spec:LGS
  door w:800 name:D
```

Over three storeys, those two lines produce three boundaries and three doors.

### Spans do not survive either

Span expansion also happens while the file is parsed. The expanded paths are what appear in the canonical JSON; the `..` spelling does not.

---

## The two lines that make a vertical run

Declare a device on each departure level and a vertical boundary for each connection. The example assumes a level above L3 because it also starts a stair there. If L3 is the last landing, give `/L3/st` its own line without `stair:` or `form:` and limit the stair declaration to `/L1..L2/st`.

```muro-part
space /L1..L3/st stair X1..X2 Y1..Y2 name:stair lease.category:common stair:N form:return
space /L1..L3/ev shaft X2..X3 Y1..Y2 name:lift lease.category:common lift:1

stack st L1..L3 type:stair
stack ev L1..L3 type:shaft
```

`stair:` and `lift:` specify the device geometry. Only `type:stair` allows passage between levels. The [schematic connection rule](../validate/runs.md#run-disconnected) checks stairs, ramps and escalators for an incident vertical boundary. It excludes lifts.

Relations that cross storeys belong to no single storey's layer, so when the building is split across files they naturally sit in the entry ([import](import.md)).

**Related** · [boundary](boundary.md) · [space](space.md)

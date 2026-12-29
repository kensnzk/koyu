---
title: Lay measurements over the plan
mode: howto
---

# Lay measurements over the plan

Keep the plan intact. Record a partition changing from 120 to 150 mm, a door from 900 to 850 mm and an unbuilt store room in a separate layer. Keep the relative paths of [a complete entry](../../examples/house/main.muro) when copying layers.

## Three files

```text
main.muro       ← the entry: grid, levels, and the order the layers stack in
  plan.muro     ← layer 1: the design
  as-built.muro ← layer 2: the measurements (stronger)
```

**The order of the `import` lines is the declaration of strength.** A later layer is stronger. The entry is the weakest layer (index 0).

```muro-part
muro 1.5
name 実測を重ねた事務所
unit mm

grid X 0 3600 7200 9000
grid Y 0 4500

level L1 0 h:2700 slab:200

import ./plan.muro
import ./as-built.muro
```

The plan layer. **Not one character of it changes for the rest of this page.**

```muro-part
space /L1/office office X1..X2 Y1..Y2 name:事務室
space /L1/hall   hall   X2..X3 Y1..Y2 name:玄関
space /L1/store  store  X3..X4 Y1..Y2 name:物置
space /out       name:外部 outside:1

boundary /L1/office /L1/hall t:120 spec:LGS
  door w:800 h:2000 name:D1

boundary /L1/hall /out t:150 spec:EW edge:S
  door w:900 h:2100 name:D2
```

## Write the as-built layer

Four things the site turned up, in four different ways of writing.

```muro-part
over /L1/office /L1/hall t:150 spec:LGS150-実測
over level L1 h:2660

over /L1/hall /out
  = door D2 w:850
  + window w:1200 h:900 at:0.8 name:W1

drop /L1/store
```

Line by line. The full spelling and the constraints are on [over / drop](../reference/muro/over-drop.md).

### Single values are replaced with `over`

```muro-part
over /L1/office /L1/hall t:150 spec:LGS150-実測
over level L1 h:2660
```

The two paths select the boundary. Only `t` and `spec` change. For other targets, see [override syntax](../reference/muro/over-drop.md).

### Sets are edited explicitly

Things several layers can hold an opinion about at the same place — doors, windows — **are not merged implicitly.** Indent under `over` and state the addition, the removal or the replacement.

```muro-part
over /L1/hall /out
  = door D2 w:850
  + window w:1200 h:900 at:0.8 name:W1
```

- `=` is **not a whole replacement.** The name stays and only the written attributes change. The line above sets D2's width to 850 and leaves its height of 2100 alone.
- An element added with `+` needs a `name:` — later statements need something to point at.
- To remove one, write `- door D2`.

**Position (`at:`) and edge (`edge:`) do not move under `=`.** When a door went in somewhere else entirely, remove it and write it again.

```muro-part
over /L1/hall /out
  - door D2
  + door w:850 h:2100 at:0.3 name:D2
```

### What was never built is removed with `drop`

```muro-part
drop /L1/store
```

**When a space goes, the boundaries that had it at one end go with it.** A boundary exists only *between* two spaces. Every other boundary is untouched.

`drop` takes spaces, zones, boundaries and columns, and errors when the target does not exist. It never silently does nothing.

## Look at the composed result

```sh
koyu check main.muro
```

```text
⚠ <absolute path>/plan.muro:line 1: A default wall was derived where /L1/office faces the outside: S 3600mm / N 3600mm / W 4500mm (11700mm over 3 runs) — write a boundary to say which outside it faces
⚠ <absolute path>/plan.muro:line 2: A default wall was derived where /L1/hall faces the outside: E 4500mm / N 3600mm (8100mm over 2 runs) — write a boundary to say which outside it faces
✔ Consistent — 3 spaces / 4 boundaries (2 warnings)
  Structural consistency only — architectural validity is what koyu validate says, separately
```

The model now has three spaces, including the exterior. The two declared boundaries remain. Two implicit exterior walls produce warnings. To name their outside space, declare the exposed edges in the plan. The measured `h:2660` sets the level’s ceiling height in millimetres.

```sh
koyu levels main.muro
```

```text
L1	z:0	h:2660	slab:200
```

## See which layer won

**This is the main return on writing as-built as a layer.** The origin of every final value can be read by machine.

```sh
koyu layers main.muro --attrs
```

```text
Layers (weakest first — later layers are stronger):
  0	<dir>/main.muro
  1	<dir>/plan.muro
  2	<dir>/as-built.muro

Attribute provenance:
  boundary:/L1/office|/L1/hall:spec	← 2 <dir>/as-built.muro
  boundary:/L1/office|/L1/hall:t	← 2 <dir>/as-built.muro
  level:L1:h	← 2 <dir>/as-built.muro
```

The provenance key is `<kind>:<target>:<attribute>`. Only the three values the measurements took away appear here — **attributes still supplied by the plan are not listed.** The list of what changed on site falls out of it directly.

## See the change as a difference

Make a second entry that composes the plan alone, and the two models can be compared directly.

```muro-part
muro 1.5
name 実測を重ねた事務所
unit mm

grid X 0 3600 7200 9000
grid Y 0 4500

level L1 0 h:2700 slab:200

import ./plan.muro
```

```sh
koyu diff plan-only.muro main.muro
```

```text
± level L1: h 2700 → 2660
− space /L1/store (store 8.10 m2)
− boundary /L1/hall | /L1/store
± boundary /L1/hall | /L1/office: t 120 → 150 / spec LGS → LGS150-実測
± boundary /L1/hall | /out edge:S: door D2 w 900 → 850 / + window W1 w:1200 h:900 name:W1
```

**That is the completion report, written out.** The exit code is 1 when there are differences and 0 when there are none, so CI can gate on "the as-built layer is still empty".

## The overrides leave no trace

An override to `t:150` and a direct declaration of `t:150` produce the same [canonical JSON](../reference/json/index.md).

```text
      "kind": "wall",
      "t": 150,
      "attrs": {
        "spec": "LGS150-実測"
      },
```

Use `layers --attrs` to inspect the value's source.

## Three holes that are easy to step in

### The target of `over` does not exist

```text
✖ <dir>/miss.muro:line 1: No such target for over: /L1/nowhere (place it after the layer that defines it)
```

Check spelling and import order. `over` requires a target that already exists.

### One layer holds two opinions about one attribute

```text
✖ <dir>/bad.muro:line 2: One layer holds two opinions about t on boundary /L1/office|/L1/hall
```

Move the override to a separate layer. This also applies if a definition already sets the attribute.

### Default walls cannot be overridden

Building mode derives default walls after composition. To change a wall's thickness or specification in a survey layer, declare its `boundary` in the plan first.

## Throw the as-built layer away

Remove `import ./as-built.muro` to recover the plan. Use the same approach for renovation, fit-out or services replacement.

<a id="related"></a>

[Composition](../reference/muro/composition.md) · [Imports](../reference/muro/import.md) · [Layers](../reference/cli/layers.md) · [Differences](../reference/cli/diff.md)

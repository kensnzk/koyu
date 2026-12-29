---
title: Splitting and layering files
mode: explanation
---

# Splitting and layering files

Separate files let contributors work on different storeys, record an exception to a typical floor or compare measurements with the plan. Keep the relative paths of [a complete entry](../../examples/house/main.muro) when copying layers.

## Separating survey values from design values {#six-rules-and-it-only-works-when-all-six-hold}

A survey can override a planned thickness without replacing the planned specification. Resolving each attribute by layer keeps that choice independent of where the entry refers to it. The [composition rules](../reference/muro/composition.md) define precedence and provenance.

## Plan and survey example {#doing-it}

`main.muro` orders the inputs.

```muro-part
muro 1.5
grid X 0 3600 7200
grid Y 0 4500
level L1 0 h:2400 slab:150
import ./plan.muro
import ./as-built.muro
```

`plan.muro` records the design.

```muro-part
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
space /out name:外部 outside:1
boundary /L1/a /L1/b t:120 spec:PW1
  door w:780 h:2000 name:D1
boundary /L1/a /out t:150 spec:EW1
boundary /L1/b /out t:150 spec:EW1
```

`as-built.muro` records measurements.

```muro-part
over /L1/a /L1/b t:125 spec:PW1-実測
over /L1/a h:2380
over /L1/a /out
  + window w:1200 h:1100 edge:S name:W9
```

Checking the entry reads both.

```text
✔ Consistent — 3 spaces / 3 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

The final dimensions alone cannot show which ones changed on site. Inspect their source layers.

```sh
npx tsx src/cli.ts layers main.muro --attrs
```

```text
Layers (weakest first — later layers are stronger):
  0	main.muro
  1	plan.muro
  2	as-built.muro

Attribute provenance:
  boundary:/L1/a|/L1/b:spec	← 2 as-built.muro
  boundary:/L1/a|/L1/b:t	← 2 as-built.muro
  space:/L1/a:h	← 2 as-built.muro
```

## Identifying the measured element {#no-bespoke-syntax-for-sets}

A name identifies an opening within its boundary or a subdivision within its space. An edit can then target that member independently of its position in a list.

```muro-part
over /L5/A/hall /L5/corridor
  - door D2                              # remove
  = door D1 w:1000                       # replace (only the attributes written are swapped)
  + window w:600 h:1200 at:0.9 name:W1   # add
drop /L5/A/store                         # a space (its relations go with it)
drop /L5/a /L5/b                         # a boundary
drop column C1                           # a column declaration
```

An unnamed member cannot be selected by name. Likewise, `drop column C1` requires a unique column declaration. See [edit targets](../reference/muro/over-drop.md).

## Definition and overwrite are different statements

A mistyped measurement target must not create a new space. Separate definitions and overrides make both a missing target and an accidental duplicate visible.

```text
✖ bad.muro:line 6: No such target for over: /L1/z (place it after the layer that defines it)
```

```text
✖ bad2.muro:line 6: Duplicate space path: /L1/a (first seen in bad2.muro at line 5)
```

## Traces of overwriting do not survive into the machine format

Writing `h:2380` directly or reaching it through an override yields identical [canonical JSON](../reference/json/index.md). Keep the source files in version control to preserve their history.

## What is not composed

Use separate entries or branches for alternatives. The [composition limits](../reference/muro/composition.md#what-is-not-composed) keep each file in the shared [path hierarchy](paths.md).

## Scope of an edit {#not-for-size-in-practice}

A small edit can stay local. The office layer in the [mixed-use example](../examples/complex.md) is 41 lines, about 6% of the [total source](../examples/index.md#scale). Check the entry to see the effect on the rest of the building.

<a id="next"></a>

[Inspect layer order](../reference/cli/layers.md)
